import { chatViewDtoSchema } from "@/features/chat/contract/chat.dto";
import { toChat } from "@/features/chat/contract/chat.mapper";
import {
  memberDtoSchema,
  selfDestructSettingDtoSchema,
} from "@/features/chat/contract/managed-chat.dto";
import {
  addMembersInputSchema,
  createGroupInputSchema,
  memberRefSchema,
  muteInputSchema,
  selfDestructInputSchema,
} from "@/features/chat/contract/managed-chat.inputs";
import { toMember, toSelfDestructSetting } from "@/features/chat/contract/managed-chat.mapper";

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

describe("managed chat contracts", () => {
  it("accepts UUID and username refs but rejects numeric ids and malformed names", () => {
    expect(memberRefSchema.parse(ID)).toBe(ID);
    expect(memberRefSchema.parse("@Alice_01")).toBe("alice_01");
    expect(memberRefSchema.safeParse("12345").success).toBe(false);
    expect(memberRefSchema.safeParse("@AB").success).toBe(false);
  });

  it("enforces create-group bounds", () => {
    expect(createGroupInputSchema.parse({ title: "Team", members: ["@alice01"] })).toEqual({
      title: "Team",
      members: ["alice01"],
    });
    expect(createGroupInputSchema.safeParse({ title: "", members: [] }).success).toBe(false);
    expect(
      createGroupInputSchema.safeParse({ title: "Team", members: Array(257).fill("@alice01") })
        .success,
    ).toBe(false);
  });

  it("enforces add-member and mute input bounds", () => {
    expect(addMembersInputSchema.safeParse({ chatId: ID, members: [] }).success).toBe(false);
    expect(muteInputSchema.safeParse({ chatId: ID, preset: "8h" }).success).toBe(true);
    expect(muteInputSchema.safeParse({ chatId: ID, preset: "30d" }).success).toBe(false);
  });

  it("accepts supported self-destruct presets and rejects unknown ones", () => {
    expect(selfDestructInputSchema.safeParse({ chatId: ID, preset: "24h" }).success).toBe(true);
    expect(selfDestructInputSchema.safeParse({ chatId: ID, preset: "90d" }).success).toBe(true);
    expect(selfDestructInputSchema.safeParse({ chatId: ID, preset: null }).success).toBe(true);
    expect(selfDestructInputSchema.safeParse({ chatId: ID, preset: "30d" }).success).toBe(false);
  });

  it("maps a self-destruct setting without inventing a chat id", () => {
    const dto = selfDestructSettingDtoSchema.parse({ preset: "7d" });
    expect(toSelfDestructSetting(dto)).toEqual({ preset: "7d" });
    expect(selfDestructSettingDtoSchema.parse({ preset: null })).toEqual({ preset: null });
    expect(selfDestructSettingDtoSchema.safeParse({ preset: "forever" }).success).toBe(false);
  });

  it("maps member DTOs without converting timestamps or inventing values", () => {
    const dto = memberDtoSchema.parse({
      userId: ID,
      username: null,
      displayName: "Alice",
      avatarKey: null,
      role: "admin",
      joinedAt: "2026-11-28T10:00:00.000Z",
    });
    expect(toMember(dto)).toEqual({
      userId: ID,
      username: null,
      displayName: "Alice",
      avatarKey: null,
      role: "admin",
      joinedAt: "2026-11-28T10:00:00.000Z",
    });
  });

  it("preserves optional viewer mute fields on the shared Chat DTO", () => {
    const dto = chatViewDtoSchema.parse({
      id: ID,
      type: "group",
      visibility: "private",
      description: null,
      title: "Team",
      unreadCount: 0,
      muted: true,
      muteExpiresAt: "2026-11-29T10:00:00.000Z",
      participants: [],
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-11-28T10:00:00.000Z",
    });
    expect(toChat(dto)).toMatchObject({
      id: ID,
      muted: true,
      muteExpiresAt: "2026-11-29T10:00:00.000Z",
    });
  });

  it("preserves the caller self-destruct preset on the shared Chat DTO", () => {
    const dto = chatViewDtoSchema.parse({
      id: ID,
      type: "direct",
      visibility: null,
      description: null,
      title: null,
      unreadCount: 0,
      selfDestructPreset: "7d",
      participants: [],
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-11-28T10:00:00.000Z",
    });
    expect(toChat(dto)).toMatchObject({ id: ID, selfDestructPreset: "7d" });
  });
});
