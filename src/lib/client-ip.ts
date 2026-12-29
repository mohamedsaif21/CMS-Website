
import { isIP } from "node:net";

type RequestHeaders = Record<
  string,
  string | string[] | undefined
>;

// Header name that Vercel sets and overwrites with the client's actual IP.
// Configuring AUTH_TRUSTED_IP_HEADER= x-real-ip is recommended when using Vercel.
// Other proxy headers (e.g. x-forwarded-for) may contain untrusted chain-of-proxy IPs;
// normalizeIpAddress rejects comma-separated values, causing fallback to shared bucket.
const TRUSTED_PROXY_HEADER_VERCEL = "x-real-ip";

const SHARED_IDENTIFIER = "shared-login-client";

function normalizeIpAddress(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes(",") || /\s/.test(trimmed)) {
    return null;
  }

  const version = isIP(trimmed);
  if (version === 4) {
    return trimmed;
  }

  if (version === 6) {
    const lower = trimmed.toLowerCase().split("%")[0];
    const [head, tail = ""] = lower.split("::");
    const headParts = head ? head.split(":").filter(Boolean) : [];
    const tailParts = tail ? tail.split(":").filter(Boolean) : [];

    const hasIpv4Tail = [...headParts, ...tailParts].some((p) => p.includes("."));
    const totalSlots = headParts.length + tailParts.length + (hasIpv4Tail ? 1 : 0);
    const missing = 8 - totalSlots;
    if (missing < 0) return null;

    const full = tail || lower.includes("::")
      ? [...headParts, ...Array(Math.max(0, missing)).fill("0"), ...tailParts]
      : headParts;
    if (full.length !== (hasIpv4Tail ? 7 : 8)) return null;

    const hextets: string[] = [];
    for (const part of full) {
      if (part.includes(".")) {
        if (part !== full[full.length - 1]) return null;
        const v4 = normalizeIpAddress(part);
        if (!v4) return null;
        const [a, b, c, d] = v4.split(".").map(Number);
        hextets.push(((a << 8) | b).toString(16).padStart(4, "0"));
        hextets.push(((c << 8) | d).toString(16).padStart(4, "0"));
        continue;
      }
      if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
      hextets.push(part.padStart(4, "0"));
    }

    if (hextets.length !== 8) return null;

    const isMappedIpv4 =
      hextets.slice(0, 5).every((h) => h === "0000") &&
      hextets[5] === "ffff";
    if (isMappedIpv4) {
      const hi = parseInt(hextets[6], 16);
      const lo = parseInt(hextets[7], 16);
      return `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
    }

    return `ipv6:${hextets.join(":")}`;
  }

  return null;
}

export function getLoginClientIdentifier(
  headers: RequestHeaders
): string {
  const mode =
    process.env.AUTH_RATE_LIMIT_MODE ?? "shared";

  if (mode === "shared") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "AUTH_RATE_LIMIT_MODE=trusted-proxy is required in production"
      );
    }
    return SHARED_IDENTIFIER;
  }

  if (mode !== "trusted-proxy") {
    throw new Error("Invalid authentication rate-limit mode");
  }

  const headerName = process.env.AUTH_TRUSTED_IP_HEADER
    ?.trim()
    .toLowerCase();

  if (!headerName) {
    throw new Error("Trusted IP header is not configured");
  }

  const headerValue = headers[headerName];

  if (typeof headerValue !== "string") {
    return SHARED_IDENTIFIER;
  }

  const normalized = normalizeIpAddress(headerValue);

  if (!normalized) {
    return SHARED_IDENTIFIER;
  }

  return normalized;
}
