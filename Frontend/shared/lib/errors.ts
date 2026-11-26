export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 500,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class HttpError extends AppError {
  constructor(code: string, message: string, status: number, details?: unknown) {
    super(code, message, status, details);
    this.name = "HttpError";
  }
}

export class ContractError extends AppError {
  constructor(
    message = "Invalid API response",
    public readonly issues: unknown = null,
  ) {
    super("CONTRACT_ERROR", message, 500, issues);
    this.name = "ContractError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super("UNAUTHORIZED", message, 401);
    this.name = "UnauthorizedError";
  }
}
