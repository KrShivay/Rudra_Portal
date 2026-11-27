// Copy the installed production dependency closure; never re-resolve the lockfile
// or ship the hoisted workspace's unrelated frontend/legacy packages.
import { cpSync, mkdirSync, readFileSync, realpathSync, existsSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname, relative, basename } from "node:path";
const target = resolve(process.argv[2]);
const service = process.argv[3] ?? "bff";
if (service !== "bff" && service !== "admin/api") throw new Error("Unknown service to package");
const source = resolve(service);
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const seen = new Map();
mkdirSync(target, { recursive: true });
function link(parent, name, destination) {
  const path = resolve(parent, "node_modules", name);
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) symlinkSync(relative(dirname(path), destination), path, "dir");
}
function copyDependency(parent, name, optional = false) {
  const req = createRequire(resolve(parent, "package.json"));
  const found = req.resolve
    .paths(name)
    ?.map((path) => resolve(path, name))
    .find((path) => existsSync(resolve(path, "package.json")));
  if (!found) {
    if (optional) return;
    throw new Error(`Missing installed production dependency: ${name}`);
  }
  const actual = realpathSync(found);
  if (seen.has(actual)) return seen.get(actual);
  const destination = resolve(target, "node_modules/.packages", String(seen.size), "package");
  seen.set(actual, destination);
  cpSync(actual, destination, {
    recursive: true,
    dereference: false,
    filter: (path) => basename(path) !== "node_modules" && !basename(path).startsWith(".env"),
  });
  const pkg = json(resolve(actual, "package.json"));
  for (const dep of new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
  ])) {
    const isOptional =
      dep in (pkg.optionalDependencies ?? {}) ||
      (pkg.peerDependenciesMeta?.[dep]?.optional === true && !(dep in (pkg.dependencies ?? {})));
    const copied = copyDependency(actual, dep, isOptional);
    if (copied) link(destination, dep, copied);
  }
  return destination;
}
cpSync(resolve(source, "package.json"), resolve(target, "package.json"));
for (const name of Object.keys(json(resolve(source, "package.json")).dependencies)) {
  link(target, name, copyDependency(source, name));
}
cpSync(resolve(source, "dist"), resolve(target, "dist"), { recursive: true });
if (service === "bff") {
  for (const directory of ["drizzle", "drizzle-sim"])
    cpSync(resolve(source, directory), resolve(target, directory), { recursive: true });
  cpSync(resolve(source, ".env.simulator.example"), resolve(target, ".env.simulator.example"));
  cpSync(resolve("deploy/scripts/migrate.mjs"), resolve(target, "migrate.mjs"));
}
console.log(
  `Packaged ${service === "bff" ? "BFF" : "admin API"} with ${seen.size} installed production packages`,
);
