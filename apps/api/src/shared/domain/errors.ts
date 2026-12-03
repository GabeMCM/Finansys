import type { ErrorCode, ErrorDetail } from "@finance/contracts";

export abstract class DomainError extends Error {
  abstract readonly status: number;
  abstract readonly code: ErrorCode;
  readonly details?: ErrorDetail[];

  protected constructor(message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = new.target.name;
    this.details = details;
  }
}

export class ValidationError extends DomainError {
  readonly status = 400;
  readonly code: ErrorCode = "VALIDATION_ERROR";

  constructor(
    message = "Dados de entrada inválidos.",
    details?: ErrorDetail[],
  ) {
    super(message, details);
  }
}

export class AuthenticationError extends DomainError {
  readonly status = 401;
  override readonly code: ErrorCode;

  constructor(
    message = "Autenticação necessária ou credenciais inválidas.",
    code: Extract<
      ErrorCode,
      "UNAUTHORIZED" | "TOKEN_EXPIRED" | "INVALID_RECOVERY_CODE"
    > = "UNAUTHORIZED",
  ) {
    super(message);
    this.code = code;
  }
}

export class ForbiddenError extends DomainError {
  readonly status = 403;
  override readonly code: ErrorCode;

  constructor(
    message = "Você não tem permissão para realizar esta operação.",
    code: Extract<ErrorCode, "FORBIDDEN" | "PASSWORD_CHANGE_REQUIRED"> =
      "FORBIDDEN",
  ) {
    super(message);
    this.code = code;
  }
}

export class TenantMismatchError extends DomainError {
  readonly status = 403;
  readonly code: ErrorCode = "FORBIDDEN";

  constructor(
    message = "A organização informada não corresponde à sessão ativa.",
  ) {
    super(message);
  }
}

export class ResourceNotFoundError extends DomainError {
  readonly status = 404;
  readonly code: ErrorCode = "NOT_FOUND";

  constructor(message = "Recurso não encontrado.") {
    super(message);
  }
}

export class DuplicateResourceError extends DomainError {
  readonly status = 409;
  override readonly code: ErrorCode;

  constructor(
    message = "Já existe um registro com os mesmos dados informados.",
    code: ErrorCode = "CONFLICT",
  ) {
    super(message);
    this.code = code;
  }
}

export class IdempotencyConflictError extends DomainError {
  readonly status = 409;
  readonly code: ErrorCode = "CONFLICT";

  constructor(
    message =
      "Chave de idempotência já utilizada para uma requisição com conteúdo diferente.",
  ) {
    super(message);
  }
}

export class DomainInvariantError extends DomainError {
  readonly status = 422;
  override readonly code: ErrorCode;

  constructor(
    message: string,
    code: ErrorCode = "BUSINESS_RULE_VIOLATION",
    details?: ErrorDetail[],
  ) {
    super(message, details);
    this.code = code;
  }
}

export class RateLimitError extends DomainError {
  readonly status = 429;
  readonly code: ErrorCode = "RATE_LIMITED";
  readonly retryAfterSeconds: number;

  constructor(
    message =
      "Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.",
    retryAfterSeconds = 60,
  ) {
    super(message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class PayloadTooLargeError extends DomainError {
  readonly status = 413;
  readonly code: ErrorCode = "PAYLOAD_TOO_LARGE";

  constructor(
    message = "O conteúdo enviado ultrapassa o limite máximo permitido.",
  ) {
    super(message);
  }
}
