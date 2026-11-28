import { otpInputSchema } from "@/features/auth/contract/otp.inputs";
import {
  registerActionInputSchema,
  registerInputSchema,
  toProfilePatchBody,
  toRegisterBody,
} from "@/features/auth/contract/register.inputs";
import { authenticatedUserDtoSchema } from "@/features/auth/contract/session.dto";
import { toDomainUser } from "@/features/auth/contract/session.mapper";

const dto = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "a@b.test",
  displayName: "A",
  createdAt: "2026-01-01T00:00:00.000Z",
  sessionVersion: 1,
  mfaEnabled: false,
  mfaEnrolledAt: null,
  emailVerifiedAt: "2026-01-02T00:00:00.000Z",
  username: "alice",
  bio: null,
  phone: null,
  avatarKey: null,
};

describe("auth contract", () => {
  it("maps a backend DTO to a domain user", () => {
    const result = toDomainUser(authenticatedUserDtoSchema.parse(dto));
    expect(result).toEqual({
      id: dto.id,
      email: dto.email,
      displayName: "A",
      emailVerifiedAt: dto.emailVerifiedAt,
      username: "alice",
      bio: null,
      phone: null,
      avatarKey: null,
    });
  });

  it("rejects invalid wire payloads with zod issues", () => {
    expect(() => authenticatedUserDtoSchema.parse({ ...dto, id: 1 })).toThrow();
  });

  it("accepts UUIDv7 user ids (Review Focus #5)", () => {
    const uuidv7 = "01954c80-7c3a-7f42-9c2e-3f1c9d4a7b60";
    expect(authenticatedUserDtoSchema.parse({ ...dto, id: uuidv7 }).id).toBe(uuidv7);
  });

  it("maps register form values to the register and profile-patch bodies without sending private keys", () => {
    const input = registerInputSchema.parse({
      name: "Alice",
      username: "alice01",
      email: "A@B.test",
      phoneNumber: "+201090423433",
      password: "Valid@123456",
      repeatPassword: "Valid@123456",
    });
    expect(toRegisterBody(input)).toEqual({
      email: "a@b.test",
      displayName: "Alice",
      password: "Valid@123456",
      deviceType: "web",
    });
    expect(toProfilePatchBody(input)).toEqual({
      username: "alice01",
      phone: "+201090423433",
    });
  });

  it("never sends key material in register or profile-patch bodies", () => {
    const input = registerActionInputSchema.parse({
      name: "Alice",
      username: "alice01",
      email: "A@B.test",
      phoneNumber: "+201090423433",
      password: "Valid@123456",
      repeatPassword: "Valid@123456",
      publicKey: "public-key",
      privateKey: "super-secret-private-key",
    });
    expect(toRegisterBody(input)).not.toHaveProperty("publicKey");
    expect(toRegisterBody(input)).not.toHaveProperty("privateKey");
    expect(toProfilePatchBody(input)).not.toHaveProperty("privateKey");
    expect(JSON.stringify(toProfilePatchBody(input))).not.toContain("super-secret-private-key");
  });

  it("enforces backend register rules and 6-digit OTPs", () => {
    expect(
      registerInputSchema.safeParse({
        name: "Alice",
        username: "a",
        email: "a@b.test",
        phoneNumber: "+201090423433",
        password: "Valid@1234",
        repeatPassword: "Valid@1234",
      }).success,
    ).toBe(false);
    expect(
      registerInputSchema.safeParse({
        name: "Alice",
        username: "alice01",
        email: "a@b.test",
        phoneNumber: "+201090423433",
        password: "short",
        repeatPassword: "short",
      }).success,
    ).toBe(false);
    expect(otpInputSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(otpInputSchema.safeParse({ code: "123456" }).success).toBe(true);
  });
});
