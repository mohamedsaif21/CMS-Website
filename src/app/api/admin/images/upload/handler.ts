import { NextResponse } from "next/server";

import { isUploadDestination, MEDIA_MAX_FILE_SIZE_BYTES, type UploadDestination } from "@/lib/media/constants";
import { MediaError, MediaValidationError } from "@/lib/media/errors";
import type { PrepareRegisteredUploadInput } from "@/lib/media/upload-intent";
import {
  RegisteredUploadError,
  RegisteredUploadValidationError,
  type RegisteredUploadErrorKind,
  type RegisteredUploadFailure,
} from "@/lib/media/upload-errors";
import type { FinalizedRegisteredUpload } from "@/lib/media/upload-orchestrator";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const MAX_REQUEST_BYTES = 600_000;
const MAX_MULTIPART_HEADER_BYTES = 8 * 1024;

type ParsedUploadForm = {
  file: { filename: string; contentType: string; bytes: Buffer };
  destination: UploadDestination;
};

class UploadRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "UploadRequestError";
    this.status = status;
    this.code = code;
  }
}

function jsonError(message: string, status: number, code: string, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ success: false, message, code, ...extra }, { status, headers: NO_STORE_HEADERS });
}

function getAllowedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>();
  const requestUrl = new URL(request.url);
  allowed.add(requestUrl.origin);
  for (const raw of [process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_SITE_URL]) {
    if (!raw) continue;
    try {
      allowed.add(new URL(raw).origin);
    } catch {
      // ignore invalid env values; request origin still applies
    }
  }
  return allowed;
}

function assertTrustedOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // non-browser/CLI clients; auth still required
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new UploadRequestError(403, "INVALID_ORIGIN", "Invalid request origin");
  }
  if (!getAllowedOrigins(request).has(originUrl.origin)) {
    throw new UploadRequestError(403, "INVALID_ORIGIN", "Invalid request origin");
  }
}

function getContentTypeBoundary(contentType: string | null): string {
  if (!contentType) throw new UploadRequestError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be multipart/form-data");
  const [type, ...params] = contentType.split(";").map((s) => s.trim());
  if (type.toLowerCase() !== "multipart/form-data") {
    throw new UploadRequestError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be multipart/form-data");
  }
  const boundaryParam = params.find((p) => p.toLowerCase().startsWith("boundary="));
  if (!boundaryParam) {
    throw new UploadRequestError(400, "INVALID_MULTIPART", "Multipart boundary is missing");
  }
  let boundary = boundaryParam.slice("boundary=".length).trim();
  if (boundary.startsWith("\"") && boundary.endsWith("\"")) boundary = boundary.slice(1, -1);
  if (!boundary || boundary.length > 200) {
    throw new UploadRequestError(400, "INVALID_MULTIPART", "Invalid multipart boundary");
  }
  return boundary;
}

function assertContentLengthWithinLimit(request: Request): void {
  const raw = request.headers.get("content-length");
  if (!raw) return; // missing Content-Length is handled by bounded stream read
  if (!/^\d+$/.test(raw)) {
    throw new UploadRequestError(400, "INVALID_CONTENT_LENGTH", "Invalid Content-Length header");
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new UploadRequestError(400, "INVALID_CONTENT_LENGTH", "Invalid Content-Length header");
  }
  if (value > MAX_REQUEST_BYTES) {
    throw new UploadRequestError(413, "REQUEST_TOO_LARGE", "Upload request is too large");
  }
}

async function readRequestBodyWithLimit(request: Request, maxBytes: number): Promise<Buffer> {
  if (!request.body) {
    throw new UploadRequestError(400, "INVALID_MULTIPART", "Request body is required");
  }
  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new UploadRequestError(413, "REQUEST_TOO_LARGE", "Upload request is too large");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

function indexOfBuffer(haystack: Buffer, needle: Buffer, fromIndex = 0): number {
  return haystack.indexOf(needle, fromIndex);
}

function parseContentDisposition(value: string | undefined): { name: string | null; filename: string | null } {
  if (!value) return { name: null, filename: null };
  const parts = value.split(";").map((p) => p.trim());
  let name: string | null = null;
  let filename: string | null = null;
  for (const part of parts.slice(1)) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    let val = part.slice(eq + 1).trim();
    if (val.startsWith("\"") && val.endsWith("\"")) val = val.slice(1, -1);
    if (key === "name") name = val;
    if (key === "filename") filename = val;
  }
  return { name, filename };
}

function parseMultipartForm(body: Buffer, boundary: string): ParsedUploadForm {
  const delimiter = Buffer.from(`--${boundary}`);
  const crlf = Buffer.from("\r\n");
  const headerSep = Buffer.from("\r\n\r\n");

  let pos = 0;
  const first = indexOfBuffer(body, delimiter, pos);
  if (first !== 0) throw new UploadRequestError(400, "INVALID_MULTIPART", "Invalid multipart payload");
  pos = first + delimiter.length;

  let file: ParsedUploadForm["file"] | null = null;
  let destination: UploadDestination | null = null;
  let fileCount = 0;
  let destinationCount = 0;

  while (pos < body.length) {
    if (body.subarray(pos, pos + 2).equals(Buffer.from("--"))) {
      break;
    }
    if (!body.subarray(pos, pos + 2).equals(crlf)) {
      if (body[pos] === 45 && body[pos + 1] === 45) break;
      throw new UploadRequestError(400, "INVALID_MULTIPART", "Invalid multipart payload");
    }
    pos += 2;
    if (pos >= body.length) break;

    const headerEnd = indexOfBuffer(body, headerSep, pos);
    if (headerEnd === -1 || headerEnd - pos > MAX_MULTIPART_HEADER_BYTES) {
      throw new UploadRequestError(400, "INVALID_MULTIPART", "Invalid multipart part headers");
    }
    const headerText = body.subarray(pos, headerEnd).toString("utf8");
    pos = headerEnd + headerSep.length;

    const nextDelimiter = indexOfBuffer(body, Buffer.concat([crlf, delimiter]), pos);
    if (nextDelimiter === -1) {
      throw new UploadRequestError(400, "INVALID_MULTIPART", "Invalid multipart payload");
    }
    const partValue = body.subarray(pos, nextDelimiter);
    pos = nextDelimiter + crlf.length + delimiter.length;

    const headers = new Map<string, string>();
    for (const line of headerText.split("\r\n")) {
      const idx = line.indexOf(":");
      if (idx <= 0) continue;
      headers.set(line.slice(0, idx).trim().toLowerCase(), line.slice(idx + 1).trim());
    }

    const disposition = parseContentDisposition(headers.get("content-disposition"));
    const name = disposition.name;
    if (name !== "file" && name !== "destination") {
      throw new UploadRequestError(400, "UNEXPECTED_FIELD", "Unexpected form field");
    }

    if (name === "destination") {
      destinationCount += 1;
      if (destinationCount > 1) {
        throw new UploadRequestError(400, "DUPLICATE_FIELD", "Duplicate destination field");
      }
      if (disposition.filename !== null) {
        throw new UploadRequestError(400, "INVALID_MULTIPART", "Invalid destination field");
      }
      const value = partValue.toString("utf8").trim();
      if (!isUploadDestination(value)) {
        throw new UploadRequestError(400, "INVALID_DESTINATION", "Invalid upload destination");
      }
      destination = value;
      continue;
    }

    fileCount += 1;
    if (fileCount > 1) {
      throw new UploadRequestError(400, "TOO_MANY_FILES", "Only one file is allowed");
    }
    if (!disposition.filename) {
      throw new UploadRequestError(400, "INVALID_MULTIPART", "File name is required");
    }
    if (partValue.length > MEDIA_MAX_FILE_SIZE_BYTES) {
      throw new UploadRequestError(413, "MEDIA_FILE_TOO_LARGE", `Image must be ${MEDIA_MAX_FILE_SIZE_BYTES} bytes or smaller`);
    }
    const contentType = (headers.get("content-type") || "application/octet-stream").trim().toLowerCase();
    file = { filename: disposition.filename, contentType, bytes: partValue };
  }

  if (!file || !destination) {
    throw new UploadRequestError(400, "MISSING_REQUIRED_FIELD", "File and destination are required");
  }
  return { file, destination };
}

export type AdminImageUploadDeps = {
  requireApiAdmin: () => Promise<{ admin: { id: string } | null; error: NextResponse | null }>;
  consumeRateLimit: (adminUserId: string) => Promise<{ allowed: boolean; retryAfter: number; attempts: number }>;
  uploadRegisteredImage: (input: PrepareRegisteredUploadInput) => Promise<FinalizedRegisteredUpload>;
};

type MappedUploadFailure = {
  status: number;
  code: string;
  message: string;
};

const REGISTERED_UPLOAD_API_ERRORS: Record<RegisteredUploadErrorKind, MappedUploadFailure> = {
  validation_error: {
    status: 400,
    code: "INVALID_IMAGE",
    message: "Invalid media upload; provider was not contacted.",
  },
  database_intent_error: {
    status: 409,
    code: "UPLOAD_INTENT_FAILED",
    message: "Unable to register upload intent; provider was not contacted.",
  },
  provider_rejection: {
    status: 502,
    code: "UPLOAD_PROVIDER_REJECTED",
    message: "Media provider rejected the upload. Verify upload status before retrying.",
  },
  provider_timeout: {
    status: 504,
    code: "UPLOAD_PROVIDER_TIMEOUT",
    message: "Media provider upload timed out; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
  },
  provider_network_error: {
    status: 502,
    code: "UPLOAD_PROVIDER_NETWORK_ERROR",
    message: "Media provider upload failed due to a connection error; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
  },
  malformed_response: {
    status: 502,
    code: "UPLOAD_RESPONSE_INVALID",
    message: "Media provider returned an invalid upload response; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
  },
  identity_mismatch: {
    status: 502,
    code: "UPLOAD_IDENTITY_MISMATCH",
    message: "Media provider response did not match the registered upload; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
  },
  database_finalization_error: {
    status: 502,
    code: "UPLOAD_FINALIZATION_FAILED",
    message: "Media upload finalization outcome is unconfirmed; inspect the media registry before retrying.",
  },
};

function isRegisteredUploadFailure(error: unknown): error is RegisteredUploadFailure {
  return error instanceof RegisteredUploadError || error instanceof RegisteredUploadValidationError;
}

function registeredUploadFailureResponse(error: RegisteredUploadFailure): NextResponse {
  if (error instanceof MediaValidationError) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
        code: error.code,
        issues: error.issues.map((i) => ({ field: i.field, message: i.message, code: i.code })),
      },
      { status: error.status, headers: NO_STORE_HEADERS },
    );
  }

  const mapped = REGISTERED_UPLOAD_API_ERRORS[error.kind];
  const status =
    (error.kind === "database_intent_error" || error.kind === "database_finalization_error") &&
    (error.status === 409 || error.status === 502)
      ? error.status
      : mapped.status;
  return jsonError(mapped.message, status, mapped.code);
}

export async function handleAdminImageUpload(request: Request, deps: AdminImageUploadDeps): Promise<NextResponse> {
  try {
    const { admin, error } = await deps.requireApiAdmin();
    if (error) return error;
    if (!admin) {
      return jsonError("Authentication required", 401, "UNAUTHORIZED");
    }

    // Origin/shape checks before reading body. No body read before auth.
    assertTrustedOrigin(request);
    assertContentLengthWithinLimit(request);
    const boundary = getContentTypeBoundary(request.headers.get("content-type"));

    // Rate limit before reading body bytes to reduce abuse cost (admin is already authenticated).
    const rate = await deps.consumeRateLimit(admin.id);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, message: "Too many upload attempts. Please try again later.", code: "RATE_LIMITED" },
        { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": String(rate.retryAfter) } },
      );
    }

    const body = await readRequestBodyWithLimit(request, MAX_REQUEST_BYTES);
    const form = parseMultipartForm(body, boundary);

    const uploaded = await deps.uploadRegisteredImage({
      buffer: form.file.bytes,
      destination: form.destination,
      declaredMimeType: form.file.contentType,
      originalName: form.file.filename,
      declaredSizeBytes: form.file.bytes.length,
      adminUserId: admin.id,
    });

    if (uploaded.status !== "PENDING" || uploaded.uploadedById !== admin.id) {
      return jsonError(
        REGISTERED_UPLOAD_API_ERRORS.database_finalization_error.message,
        REGISTERED_UPLOAD_API_ERRORS.database_finalization_error.status,
        REGISTERED_UPLOAD_API_ERRORS.database_finalization_error.code,
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          fileId: uploaded.fileId,
          imagePublicId: uploaded.imagePublicId,
          url: uploaded.url,
          filePath: uploaded.filePath,
          name: uploaded.name,
          width: uploaded.width,
          height: uploaded.height,
          size: uploaded.size,
          mimeType: uploaded.mimeType,
          format: uploaded.format,
          destination: uploaded.destination,
          folder: uploaded.folder,
        },
      },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof UploadRequestError) {
      return jsonError(error.message, error.status, error.code);
    }
    if (isRegisteredUploadFailure(error)) {
      return registeredUploadFailureResponse(error);
    }
    if (error instanceof MediaValidationError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
          code: error.code,
          issues: error.issues.map((i) => ({ field: i.field, message: i.message, code: i.code })),
        },
        { status: error.status, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof MediaError) {
      return jsonError(error.message, error.status, error.code);
    }

    console.error("Admin image upload failed:", error);
    return jsonError("Internal server error", 500, "INTERNAL_ERROR");
  }
}

export const ADMIN_IMAGE_UPLOAD_MAX_REQUEST_BYTES = MAX_REQUEST_BYTES;

