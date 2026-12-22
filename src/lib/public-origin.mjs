const DEFAULT_PUBLIC_ORIGIN = "https://abodi-chat.onrender.com";

function normalizeOrigin(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (
      url.hostname === "0.0.0.0" ||
      url.hostname === "::" ||
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1"
    ) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function getPublicAppOrigin(headers, env = process.env) {
  const configuredOrigin =
    normalizeOrigin(env.APP_BASE_URL) ??
    normalizeOrigin(env.RENDER_EXTERNAL_URL);

  if (configuredOrigin) return configuredOrigin;

  const forwardedHost = headers?.get?.("x-forwarded-host");
  const host = forwardedHost?.split(",")[0]?.trim();
  if (host) {
    const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const origin = normalizeOrigin(`${forwardedProto === "http" ? "http" : "https"}://${host}`);
    if (origin) return origin;
  }

  return DEFAULT_PUBLIC_ORIGIN;
}
