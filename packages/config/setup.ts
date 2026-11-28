import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup, configure } from "@testing-library/react";
// findBy*/waitFor default to 1 s, which flakes when package suites share the CPU.
configure({ asyncUtilTimeout: 5_000 });
afterEach(cleanup);
