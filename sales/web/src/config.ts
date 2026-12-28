export function validateConfig(value: unknown, origin: string) {
  if (
    !value ||
    typeof value !== "object" ||
    !("apiUrl" in value) ||
    value.apiUrl !== origin ||
    Object.keys(value).some((k) => k !== "apiUrl" && k !== "releaseId") ||
    ("releaseId" in value &&
      (typeof value.releaseId !== "string" || !/^[-a-zA-Z0-9_.]{1,100}$/.test(value.releaseId)))
  )
    throw new Error();
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        /^(?:127\.0\.0\.1|(?:[a-z0-9-]+\.)*localhost)$/.test(url.hostname)
      ))
  )
    throw new Error();
  return origin;
}
