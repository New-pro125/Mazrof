import { toActionError } from "@/shared/lib/action-result";
import { AppError, ContractError, HttpError, UnauthorizedError } from "@/shared/lib/errors";

describe("typed errors", () => {
  it("carries code and status", () => {
    expect(new HttpError("CONFLICT", "dup", 409)).toMatchObject({
      code: "CONFLICT",
      message: "dup",
      status: 409,
    });
    expect(new AppError("X", "x", 500)).toBeInstanceOf(Error);
    expect(new ContractError()).toMatchObject({ code: "CONTRACT_ERROR" });
    expect(new UnauthorizedError()).toMatchObject({ code: "UNAUTHORIZED", status: 401 });
    expect(
      new HttpError("VALIDATION_ERROR", "bad", 400, [{ path: "email", message: "invalid" }]),
    ).toMatchObject({
      details: [{ path: "email", message: "invalid" }],
    });
  });

  it("maps contract errors and forwards their issues", () => {
    const issues = [{ path: "email", message: "invalid" }];
    const error = new ContractError("bad payload", issues);

    expect(error).toMatchObject({ code: "CONTRACT_ERROR", details: issues });
    expect(toActionError(error)).toMatchObject({
      code: "CONTRACT_ERROR",
      message: "bad payload",
      fieldErrors: { email: ["invalid"] },
    });
  });

  it("maps rate-limit errors to the retryable conflict code", () => {
    expect(toActionError(new AppError("RATE_LIMITED", "slow down", 429))).toMatchObject({
      code: "CONFLICT",
      message: "slow down",
    });
  });

  it("keeps an E2EE device conflict distinct from rate limiting", () => {
    expect(
      toActionError(new AppError("E2EE_DEVICE_CONFLICT", "already registered", 409)),
    ).toMatchObject({
      code: "E2EE_DEVICE_CONFLICT",
      message: "already registered",
    });
    expect(toActionError(new AppError("RATE_LIMITED", "slow down", 429))).toMatchObject({
      code: "CONFLICT",
    });
  });

  it.each([
    ["NOT_CHAT_MEMBER", "Not a chat member"],
    ["USER_BLOCKED", "Conversation blocked"],
    ["E2EE_NOT_ALLOWED", "Secret chat"],
  ] as const)("preserves the %s code for unavailable-chat errors", (code, message) => {
    expect(toActionError(new AppError(code, message, 403))).toMatchObject({
      code,
      message,
    });
  });
});
