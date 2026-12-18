// Named re-exports keep the lazy Sentry chunk tree-shaken (a namespace import pulls the whole SDK).
export { captureException, init, withScope } from "@sentry/react";
