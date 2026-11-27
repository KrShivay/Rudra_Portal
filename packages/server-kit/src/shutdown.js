/**
 * @param {() => Promise<void>} close
 * @param {number} timeoutMs
 */
export function installShutdown(close, timeoutMs) {
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    const timer = setTimeout(() => process.exit(1), timeoutMs);
    timer.unref();
    void close()
      .then(
        () => {
          clearTimeout(timer);
        },
        () => {
          clearTimeout(timer);
          process.exitCode = 1;
        },
      )
      .finally(() => {
        process.off("SIGINT", shutdown);
        process.off("SIGTERM", shutdown);
      });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
