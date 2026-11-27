import fs from "node:fs";
import { mkdir, open, readdir, rename, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const MAX_PENDING_LINES = 10_000;

/**
 * @param {unknown} error
 * @param {string} code
 */
function hasCode(error, code) {
  return /** @type {NodeJS.ErrnoException | null} */ (error)?.code === code;
}

export class LogFile {
  /** @type {import("node:fs/promises").FileHandle | undefined} */
  file;
  size = 0;
  /** @type {number | undefined} */
  nextArchive;
  checkedRetention = false;
  /** @type {number | undefined} */
  repairSize;
  /** @type {string[]} */
  pending = [];
  /** @type {Promise<void> | undefined} */
  draining;
  /** @type {Promise<void> | undefined} */
  closing;
  reportedFailure = false;
  dropped = 0;
  onExit = () => {
    if (!this.pending.length) return;
    try {
      fs.appendFileSync(this.path, this.pending.join(""), { mode: 0o640 });
      this.pending = [];
    } catch {
      // Exit must not fail if the log file is unavailable.
    }
  };

  /**
   * @param {string} path
   * @param {number} maxBytes
   * @param {number} keep
   */
  constructor(path, maxBytes, keep) {
    this.path = path;
    this.maxBytes = maxBytes;
    this.keep = keep;
    process.on("exit", this.onExit);
  }

  /** @param {string} line */
  write(line) {
    if (this.closing) return;
    if (this.pending.length >= MAX_PENDING_LINES) {
      if (this.dropped++ === 0) {
        try {
          fs.writeSync(2, "Log file queue full; dropping records\n");
        } catch {
          // An unavailable stderr must not affect the application.
        }
      }
      return;
    }
    this.pending.push(line);
    this.draining ??= this.drain();
  }

  close() {
    process.removeListener("exit", this.onExit);
    return (this.closing ??= this.finish());
  }

  async finish() {
    await this.draining;
    await this.closeFile().catch(() => this.reportFailure());
  }

  async drain() {
    while (this.pending.length) {
      const batch = this.pending;
      this.pending = [];
      if (this.dropped) {
        batch.push(
          JSON.stringify({
            level: 40,
            time: Date.now(),
            msg: `Log file queue full; dropped ${this.dropped} records`,
          }) + "\n",
        );
        this.dropped = 0;
      }
      for (const line of batch) {
        try {
          await this.append(Buffer.from(line));
          this.reportedFailure = false;
        } catch {
          this.reportFailure();
          await this.closeFile().catch(() => {});
        }
      }
    }
    this.draining = undefined;
  }

  /** @returns {Promise<import("node:fs/promises").FileHandle>} */
  async openFile() {
    if (this.file) return this.file;
    await mkdir(dirname(this.path), { recursive: true, mode: 0o750 });
    try {
      this.file = await open(this.path, "ax", 0o640);
      await this.file.chmod(0o640);
    } catch (error) {
      if (!hasCode(error, "EEXIST")) throw error;
      this.file = await open(this.path, "a", 0o640);
    }
    if (this.repairSize !== undefined) {
      await this.file.truncate(this.repairSize);
      this.repairSize = undefined;
    }
    this.size = (await this.file.stat()).size;
    return this.file;
  }

  /** @param {Buffer} line */
  async append(line) {
    if (this.nextArchive !== undefined) await this.rotate();
    let file = await this.openFile();
    // Keep oversized records whole and avoid rotating an empty active file.
    if (this.size > 0 && this.size + line.length > this.maxBytes) {
      this.nextArchive = this.keep;
      await this.rotate();
      file = await this.openFile();
    }

    let offset = 0;
    try {
      while (offset < line.length) {
        const { bytesWritten } = await file.write(line, offset, line.length - offset);
        if (!bytesWritten) throw new Error("Empty log write");
        offset += bytesWritten;
      }
      this.size += offset;
    } catch (error) {
      if (offset) {
        this.repairSize = this.size;
        await file.truncate(this.size);
        this.repairSize = undefined;
      }
      throw error;
    }
  }

  async rotate() {
    await this.closeFile();
    if (!this.checkedRetention) {
      // A restart can lower the archive count.
      const parent = dirname(this.path);
      const prefix = basename(this.path) + ".";
      for (const entry of await readdir(parent, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.startsWith(prefix)) continue;
        const index = entry.name.slice(prefix.length);
        if (/^[1-9]\d*$/.test(index) && Number(index) > this.keep) {
          await unlink(join(parent, entry.name));
        }
      }
      this.checkedRetention = true;
    }
    // Resume at the failed rename so a retry cannot shift archives twice.
    while (this.nextArchive !== undefined && this.nextArchive > 0) {
      const index = this.nextArchive;
      const source = index === 1 ? this.path : `${this.path}.${index - 1}`;
      try {
        await rename(source, `${this.path}.${index}`);
      } catch (error) {
        if (!hasCode(error, "ENOENT")) throw error;
      }
      this.nextArchive = index - 1;
    }
    this.nextArchive = undefined;
  }

  async closeFile() {
    const file = this.file;
    this.file = undefined;
    await file?.close();
  }

  reportFailure() {
    if (this.reportedFailure) return;
    this.reportedFailure = true;
    try {
      fs.writeSync(2, "Log file write failed; retrying on the next record\n");
    } catch {
      // An unavailable stderr must not affect the application either.
    }
  }
}
