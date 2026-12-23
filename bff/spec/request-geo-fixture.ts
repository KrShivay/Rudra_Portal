import { vi } from "vitest";
import type { InjectOptions } from "fastify";
import { requiresLocation } from "../src/platform/location.js";

vi.mock("../src/app.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/app.js")>();
  return {
    ...actual,
    async buildApp(...args: Parameters<typeof actual.buildApp>) {
      const app = await actual.buildApp(...args);
      const inject = app.inject.bind(app);
      Object.defineProperty(app, "inject", {
        value(options?: InjectOptions | string, callback?: unknown) {
          if (typeof options === "string") options = { url: options };
          if (!options) return inject();
          const headers: NonNullable<InjectOptions["headers"]> = { ...options.headers };
          const url =
            typeof options.url === "string"
              ? options.url
                  .split("?")[0]
                  ?.replace(/%[\da-f]{2}/gi, (byte) =>
                    String.fromCharCode(Number.parseInt(byte.slice(1), 16)),
                  )
              : undefined;
          if (
            requiresLocation(options.method ?? "GET", url) &&
            !Object.keys(headers).some((name) => name.toLowerCase() === "x-geo")
          )
            headers["x-geo"] =
              "19.076,72.8777,10," +
              Date.now() +
              (url?.startsWith("/app/") ? ",precise,real" : ",precise");
          return Reflect.apply(inject, app, [
            { ...options, headers },
            ...(callback ? [callback] : []),
          ]);
        },
      });
      return app;
    },
  };
});
