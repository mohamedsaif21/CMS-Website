import { Prisma } from "../../generated/prisma/client";

export type ServiceErrorCode =
  | "SERVICE_NOT_FOUND"
  | "SLUG_CONFLICT"
  | "SERVICE_HAS_ENQUIRIES"
  | "SERVICE_MEDIA_CONFLICT"
  | "INVALID_STORED_SERVICE_DATA"
  | "VALIDATION_ERROR";

export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  readonly status: number;

  constructor(code: ServiceErrorCode, message: string, status: number) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
    this.status = status;
  }
}

export class ServiceNotFoundError extends ServiceError {
  constructor() {
    super("SERVICE_NOT_FOUND", "Service not found", 404);
    this.name = "ServiceNotFoundError";
  }
}

export class ServiceSlugConflictError extends ServiceError {
  constructor(slug?: string) {
    super(
      "SLUG_CONFLICT",
      slug ? `Service slug "${slug}" is already in use` : "Service slug is already in use",
      409
    );
    this.name = "ServiceSlugConflictError";
  }
}

export class ServiceHasEnquiriesError extends ServiceError {
  constructor() {
    super(
      "SERVICE_HAS_ENQUIRIES",
      "Cannot delete a service with linked enquiries",
      409
    );
    this.name = "ServiceHasEnquiriesError";
  }
}

export class ServiceMediaConflictError extends ServiceError {
  constructor(message = "Service image cannot be attached in its current state") {
    super("SERVICE_MEDIA_CONFLICT", message, 409);
    this.name = "ServiceMediaConflictError";
  }
}

export class InvalidStoredServiceDataError extends ServiceError {
  constructor() {
    super(
      "INVALID_STORED_SERVICE_DATA",
      "Stored service data is invalid",
      500
    );
    this.name = "InvalidStoredServiceDataError";
  }
}

export class ServiceValidationError extends ServiceError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message, 400);
    this.name = "ServiceValidationError";
  }
}

export function isServiceError(error: unknown): error is ServiceError {
  return error instanceof ServiceError;
}

function getPrismaErrorTarget(error: Prisma.PrismaClientKnownRequestError): string {
  const target = error.meta?.target;

  if (typeof target === "string") {
    return target;
  }

  if (Array.isArray(target)) {
    return target.map((item) => String(item)).join(",");
  }

  return "";
}

function getPrismaErrorCode(error: unknown): string | undefined {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    (typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof (error as { code: unknown }).code === "string")
  ) {
    return (error as { code: string }).code;
  }

  return undefined;
}

export function isSlugUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (error.code !== "P2002") {
    return false;
  }

  const target = getPrismaErrorTarget(error);
  return target === "" || target.includes("slug");
}

export function isEnquiryForeignKeyViolation(error: unknown): boolean {
  const code = getPrismaErrorCode(error);

  if (code === "23503" || code === "P2003" || code === "P2014") {
    return true;
  }

  if (error instanceof Error) {
    return /enquiries_service_id_fkey|foreign key constraint/i.test(
      error.message
    );
  }

  return false;
}

export function mapServiceDatabaseError(error: unknown): unknown {
  if (isSlugUniqueViolation(error)) {
    return new ServiceSlugConflictError();
  }

  if (isEnquiryForeignKeyViolation(error)) {
    return new ServiceHasEnquiriesError();
  }

  return error;
}
