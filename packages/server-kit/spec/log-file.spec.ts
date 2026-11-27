import fs from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LogFile } from "@rd/server-kit/log-file";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "rudra-log-"));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

it("counts UTF-8 bytes, resumes an existing file and rotates only above the limit", async () => {
  const path = join(root, "app.log");
  const line = "é\n";
  await writeFile(path, line);
  const file = new LogFile(path, 2 * Buffer.byteLength(line), 2);
  file.write(line);
  file.write("new\n");
  await file.close();
  expect(await readFile(path + ".1", "utf8")).toBe(line.repeat(2));
  expect(await readFile(path, "utf8")).toBe("new\n");
  expect((await readdir(root)).sort()).toEqual(["app.log", "app.log.1"]);
});

it("keeps only the configured number of archives and preserves an oversized record", async () => {
  const path = join(root, "app.log");
  await writeFile(path + ".3", "older archive\n");
  const file = new LogFile(path, 2, 2);
  for (const record of ["a\n", "b\n", "c\n", "oversized\n", "d\n"]) file.write(record);
  await file.close();
  expect((await readdir(root)).sort()).toEqual(["app.log", "app.log.1", "app.log.2"]);
  expect(await readFile(path, "utf8")).toBe("d\n");
  expect(await readFile(path + ".1", "utf8")).toBe("oversized\n");
  expect(await readFile(path + ".2", "utf8")).toBe("c\n");
});

it("drains concurrent producers in write order across rotations when closed", async () => {
  const path = join(root, "app.log");
  const file = new LogFile(path, 1024, 50);
  const written: string[] = [];
  await Promise.all(
    Array.from({ length: 1000 }, async (_, id) => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      const line = JSON.stringify({ id, msg: "record é" }) + "\n";
      written.push(line);
      file.write(line);
    }),
  );
  await Promise.all([file.close(), file.close()]);
  const names = await readdir(root);
  expect(names.length).toBeGreaterThan(1);
  const parts = await Promise.all(
    Array.from({ length: names.length }, (_, offset) => {
      const index = names.length - offset - 1;
      return readFile(index ? `${path}.${index}` : path, "utf8");
    }),
  );
  expect(parts.join("")).toBe(written.join(""));
});

it("reports a failure once and retries opening on a later write", async () => {
  const path = join(root, "app.log");
  await mkdir(path);
  const diagnostic = vi.spyOn(fs, "writeSync").mockReturnValue(0);
  const file = new LogFile(path, 1024, 2);
  expect(() => {
    file.write("blocked\n");
    file.write("also blocked\n");
  }).not.toThrow();
  await vi.waitFor(() => expect(diagnostic).toHaveBeenCalledTimes(1));
  await rm(path, { recursive: true });
  file.write("recovered\n");
  await file.close();
  expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
    2,
    expect.stringMatching(/Log file write failed/),
  );
  expect(await readFile(path, "utf8")).toMatch(/recovered\n$/);
});

it("bounds the queue and reports each overflow once when it drains", async () => {
  const diagnostic = vi.spyOn(fs, "writeSync").mockReturnValue(0);
  const file = new LogFile(join(root, "app.log"), 1_000_000, 2);
  const lines: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const append = vi.spyOn(file as unknown as { append: (line: Buffer) => Promise<void> }, "append");
  append.mockImplementation(async (line) => {
    if (!lines.length) {
      lines.push(line.toString());
      await blocked;
    } else lines.push(line.toString());
  });
  file.write("in flight\n");
  for (let i = 0; i < 10_002; i++) file.write(`record ${i}\n`);
  expect(diagnostic).toHaveBeenCalledTimes(1);
  release();
  await file.close();
  expect(lines).toHaveLength(10_002);
  expect(lines).not.toContain("record 10000\n");
  expect(JSON.parse(lines.at(-1)!)).toMatchObject({
    level: 40,
    time: expect.any(Number),
    msg: "Log file queue full; dropped 2 records",
  });
});

it("flushes only pending records on exit and removes its listener on close", async () => {
  const path = join(root, "app.log");
  const before = process.listeners("exit");
  const file = new LogFile(path, 1024, 2);
  const listener = process.listeners("exit").find((candidate) => !before.includes(candidate));
  expect(listener).toBeDefined();
  file.write("in flight\n");
  file.write("pending\n");
  listener!(0);
  expect(await readFile(path, "utf8")).toBe("pending\n");
  await file.close();
  expect(process.listeners("exit")).not.toContain(listener);
  expect(await readFile(path, "utf8")).toBe("pending\nin flight\n");
});
