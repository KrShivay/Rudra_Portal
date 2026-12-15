export const sessionCookie = process.env.SESSION_COOKIE_SECURE === "false" ? "sid" : "__Host-sid";

export function loginBody(mobile, password, { id, challenge }) {
  const sum = /^(\d+) \+ (\d+)$/.exec(challenge);
  if (!sum || typeof id !== "string") throw new Error("Unexpected captcha challenge");
  return { mobile, password, captcha: { id, answer: String(Number(sum[1]) + Number(sum[2])) } };
}

export function writeHeaders(portalOrigin) {
  return {
    Origin: portalOrigin,
    "X-Requested-With": "portal",
    "Content-Type": "application/json",
  };
}
