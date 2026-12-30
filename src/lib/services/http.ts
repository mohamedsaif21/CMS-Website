import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { MediaAttachmentError } from "@/lib/media/media-attachment-guard";
import { isServiceError } from "./errors";
import { toValidationIssues } from "../../validations/service";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export function serviceJsonResponse<T>(
  data: T,
  status = 200
): NextResponse {
  return NextResponse.json(
    {
      success: true,
      data,
    },
    {
      status,
      headers: NO_STORE_HEADERS,
    }
  );
}

export function serviceErrorJsonResponse(
  message: string,
  status: number,
  code?: string,
  errors?: Array<{ path: string; message: string }>
): NextResponse {
  return NextResponse.json(
    {
      success: false,
      message,
      ...(code ? { code } : {}),
      ...(errors ? { errors } : {}),
    },
    {
      status,
      headers: NO_STORE_HEADERS,
    }
  );
}

export async function parseJsonRequestBody(request: Request): Promise<unknown> {
  let text: string;

  try {
    text = await request.text();
  } catch {
    throw new SyntaxError("Malformed JSON body");
  }

  if (text.trim().length === 0) {
    throw new SyntaxError("Malformed JSON body");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new SyntaxError("Malformed JSON body");
  }
}

export function mapServiceRouteError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return serviceErrorJsonResponse(
      "Validation failed",
      400,
      "VALIDATION_ERROR",
      toValidationIssues(error)
    );
  }

  if (error instanceof SyntaxError) {
    return serviceErrorJsonResponse(
      "Malformed JSON body",
      400,
      "INVALID_JSON"
    );
  }

  if (error instanceof Error && error.message.startsWith("Duplicate query parameter:")) {
    return serviceErrorJsonResponse(
      error.message,
      400,
      "VALIDATION_ERROR"
    );
  }

  if (error instanceof MediaAttachmentError) {
    const message =
      error.code === "SERVICE_MEDIA_NOT_FOUND"
        ? "Selected image was not found"
        : "Selected image cannot be attached";
    return serviceErrorJsonResponse(message, error.status, "SERVICE_MEDIA_CONFLICT");
  }

  if (isServiceError(error)) {
    return serviceErrorJsonResponse(
      error.message,
      error.status,
      error.code
    );
  }

  console.error("Admin service request failed:", error);

  return serviceErrorJsonResponse(
    "Internal server error",
    500,
    "INTERNAL_ERROR"
  );
}
