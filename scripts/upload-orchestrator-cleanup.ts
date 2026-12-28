export type CleanupTarget =
  | { kind: "mediaAsset"; fileKey: string }
  | { kind: "user"; id: string };

export type CleanupRegistry = {
  trackAsset: (fileKey: string) => void;
  trackUser: (id: string) => void;
  targets: () => CleanupTarget[];
};

export function createCleanupRegistry(): CleanupRegistry {
  const seen = new Set<string>();
  const registered: CleanupTarget[] = [];
  const add = (target: CleanupTarget): void => {
    const key =
      target.kind === "mediaAsset"
        ? `mediaAsset:${target.fileKey}`
        : `user:${target.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    registered.push(target);
  };
  return {
    trackAsset: (fileKey) => add({ kind: "mediaAsset", fileKey }),
    trackUser: (id) => add({ kind: "user", id }),
    targets: () => registered.slice(),
  };
}

export type CleanupExecutor = {
  deleteMediaAssetByFileKey: (fileKey: string) => Promise<unknown>;
  deleteUserById: (id: string) => Promise<unknown>;
  fingerprint: () => Promise<string>;
};

export type CleanupErrorReport = {
  target: { kind: CleanupTarget["kind"]; id: string };
  name: string;
  code?: string;
};

export type CleanupReport = {
  targets: CleanupTarget[];
  errors: CleanupErrorReport[];
  beforeFingerprint: string;
  afterFingerprint: string;
  fingerprintMatches: boolean;
  ok: boolean;
};

export function sanitizeCleanupError(error: unknown): {
  name: string;
  code?: string;
} {
  const name =
    error instanceof Error && error.name
      ? error.name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 64) || "UnknownError"
      : "UnknownError";
  const rawCode =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;
  return typeof rawCode === "string" && /^[A-Za-z0-9_]+$/.test(rawCode)
    ? { name, code: rawCode }
    : { name };
}

export function targetId(target: CleanupTarget): string {
  return target.kind === "mediaAsset" ? target.fileKey : target.id;
}

export async function runCleanup(
  registry: CleanupRegistry,
  executor: CleanupExecutor,
  beforeFingerprint: string,
): Promise<CleanupReport> {
  const targets = registry.targets();
  const orderedTargets = [
    ...targets.filter((target) => target.kind === "mediaAsset"),
    ...targets.filter((target) => target.kind === "user"),
  ];
  const errors: CleanupErrorReport[] = [];
  for (const target of orderedTargets) {
    const id = targetId(target);
    try {
      if (target.kind === "mediaAsset") {
        await executor.deleteMediaAssetByFileKey(target.fileKey);
      } else {
        await executor.deleteUserById(target.id);
      }
    } catch (error) {
      const sanitized = sanitizeCleanupError(error);
      const payload = { target: { kind: target.kind, id }, ...sanitized };
      errors.push(payload);
      console.error("[test-cleanup-error]", payload);
    }
  }
  const afterFingerprint = await executor.fingerprint();
  const fingerprintMatches = afterFingerprint === beforeFingerprint;
  if (!fingerprintMatches) {
    console.error("[test-cleanup-fingerprint-mismatch]", {
      attempted: targets.length,
      errors: errors.length,
    });
  }
  return {
    targets,
    errors,
    beforeFingerprint,
    afterFingerprint,
    fingerprintMatches,
    ok: errors.length === 0 && fingerprintMatches,
  };
}
