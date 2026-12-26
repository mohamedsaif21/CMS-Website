
import { isIP } from "node:net";

type RequestHeaders = Record<
  string,
  string | string[] | undefined
>;

export function getLoginClientIdentifier(
  headers: RequestHeaders
): string {
  const mode =
    process.env.AUTH_RATE_LIMIT_MODE ?? "shared";

  if (mode === "shared") {
    return "shared-login-client";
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
    return "shared-login-client";
  }

  const ip = headerValue.trim();

  if (isIP(ip) === 0) {
    return "shared-login-client";
  }

  return ip;
}
