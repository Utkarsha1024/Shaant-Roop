const ASSET_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8085";

const ALLOWED_EXTERNAL_HOSTS = new Set(["res.cloudinary.com"]);

export function assetUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "";

  const base = ASSET_BASE.replace(/\/+$/, "");

  try {
    const parsed = new URL(rawUrl);

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }

    if (
      parsed.protocol === "https:" &&
      ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)
    ) {
      return rawUrl;
    }

    const isLocalHost =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname.startsWith("192.168.");

    if (isLocalHost) {
      return `${base}${parsed.pathname}`;
    }

    return "";
  } catch {
    const path = "/" + rawUrl.replace(/^\/+/, "");
    return `${base}${path}`;
  }
}