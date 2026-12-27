import "server-only";

import ImageKit from "@imagekit/nodejs";
import { getImageKitEnv } from "./env";
import { getImageKitMediaConfig } from "./config";

let cachedClient: ImageKit | null = null;

export function getImageKitClient(): ImageKit {
  if (cachedClient) return cachedClient;

  const env = getImageKitEnv();
  // Ensure configured root is validated before exposing a client.
  getImageKitMediaConfig(env);

  cachedClient = new ImageKit({
    privateKey: env.IMAGEKIT_PRIVATE_KEY,
  });

  return cachedClient;
}

export function resetImageKitClient(): void {
  cachedClient = null;
}
