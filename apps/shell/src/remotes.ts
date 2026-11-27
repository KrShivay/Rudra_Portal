import { registerRemotes, loadRemote } from "@module-federation/enhanced/runtime";
import type { AppConfig, RemoteRoutes } from "@rd/platform";

export interface RemoteRuntime {
  register: (
    entries: Array<{ name: string; entry: string }>,
    options?: { force?: boolean },
  ) => void;
  load: (id: string) => Promise<{ routes: RemoteRoutes } | null>;
}
const federation: RemoteRuntime = {
  register: (entries, options) => registerRemotes(entries, options),
  load: (id) => loadRemote<{ routes: RemoteRoutes }>(id),
};

async function loadRoutes(name: string, runtime: RemoteRuntime) {
  try {
    const module = await runtime.load(name + "/routes");
    if (!module || !Array.isArray(module.routes?.routes) || !Array.isArray(module.routes.services))
      throw new Error("Invalid route export");
    return { name, contract: module.routes, failed: false as const };
  } catch {
    return { name, failed: true as const };
  }
}

export async function loadRemoteRoutes(config: AppConfig, runtime: RemoteRuntime = federation) {
  runtime.register(Object.entries(config.remotes).map(([name, entry]) => ({ name, entry })));
  return Promise.all(Object.keys(config.remotes).map((name) => loadRoutes(name, runtime)));
}

export async function reloadRemoteRoutes(
  name: string,
  config: AppConfig,
  runtime: RemoteRuntime = federation,
) {
  runtime.register([{ name, entry: config.remotes[name]! }], { force: true });
  return loadRoutes(name, runtime);
}

export type LoadedRemote = Awaited<ReturnType<typeof loadRoutes>>;
