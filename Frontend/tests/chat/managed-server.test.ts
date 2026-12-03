import {
  deleteManagedChat,
  getInvite,
  getMembers,
  patchMute,
  patchSelfDestruct,
  patchVisibility,
  postAddMembers,
  postCreateChannel,
  postCreateGroup,
  postIssueInvite,
  postJoinInvite,
  postLeave,
  postPromoteAdmin,
  postSubscribe,
  searchMembers,
} from "@/features/chat/server/managed-chats";
import { backendFetch } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({ backendFetch: jest.fn() }));
jest.mock("@/shared/server/auth", () => ({ requireAccessToken: jest.fn(() => "access") }));

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const USER = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const chatDto = {
  id: ID,
  type: "group",
  visibility: "private",
  description: null,
  title: "Team",
  unreadCount: 0,
  participants: [],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:00:00.000Z",
};
const memberDto = {
  userId: USER,
  username: "alice01",
  displayName: "Alice",
  avatarKey: null,
  role: "admin",
  joinedAt: "2026-11-28T10:00:00.000Z",
};
const inviteDto = {
  tokenHint: "abcd",
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:00:00.000Z",
};
const muteDto = { chatId: ID, muted: true, muteExpiresAt: null };

function expectCall(path: string, method?: string, body?: unknown) {
  expect(backendFetch).toHaveBeenCalledWith(path, {
    cache: "no-store",
    token: "access",
    ...(method ? { method } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("managed chat gateway", () => {
  beforeEach(() => jest.clearAllMocks());

  it("creates a group with refs and no-store", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(chatDto);
    const chat = await postCreateGroup({ title: "Team", members: ["alice01"] });
    expect(chat.id).toBe(ID);
    expectCall("/api/chats/group", "POST", { title: "Team", members: ["alice01"] });
  });

  it("creates a channel and subscribes", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(chatDto);
    await postCreateChannel({ title: "News", description: "Updates" });
    expectCall("/api/chats/channel", "POST", { title: "News", description: "Updates" });
    await postSubscribe(ID);
    expectCall(`/api/chats/${ID}/subscribe`, "POST");
  });

  it("reads and rotates invites", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce(inviteDto);
    await getInvite(ID);
    expectCall(`/api/chats/${ID}/invite`);
    (backendFetch as jest.Mock).mockResolvedValueOnce({
      ...inviteDto,
      token: "tok",
      url: "https://app/invite/tok",
      rotated: true,
    });
    await postIssueInvite(ID);
    expectCall(`/api/chats/${ID}/invite`, "POST");
  });

  it("joins by token and lists/searches members", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce(chatDto);
    await postJoinInvite("tok");
    expectCall("/api/chats/invite/tok/join", "POST");
    (backendFetch as jest.Mock).mockResolvedValueOnce([memberDto]);
    await getMembers(ID);
    expectCall(`/api/chats/${ID}/members`);
    (backendFetch as jest.Mock).mockResolvedValueOnce([memberDto]);
    await searchMembers(ID, "alice");
    expectCall(`/api/chats/${ID}/members/search?q=alice&limit=30`);
  });

  it("writes membership, visibility, mute, leave and delete calls", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(chatDto);
    await patchVisibility(ID, "public");
    expectCall(`/api/chats/${ID}/visibility`, "PATCH", { visibility: "public" });
    (backendFetch as jest.Mock).mockResolvedValueOnce([memberDto]);
    await postAddMembers(ID, ["alice01"]);
    expectCall(`/api/chats/${ID}/members`, "POST", { members: ["alice01"] });
    (backendFetch as jest.Mock).mockResolvedValueOnce(memberDto);
    await postPromoteAdmin(ID, USER);
    expectCall(`/api/chats/${ID}/members/${USER}/admin`, "POST");
    (backendFetch as jest.Mock).mockResolvedValueOnce(null);
    await deleteManagedChat(ID);
    expectCall(`/api/chats/${ID}`, "DELETE");
    await postLeave(ID);
    expectCall(`/api/chats/${ID}/leave`, "POST");
    (backendFetch as jest.Mock).mockResolvedValueOnce(muteDto);
    await patchMute(ID, "8h");
    expectCall(`/api/chats/${ID}/mute`, "PATCH", { preset: "8h" });
  });

  it("sets and clears the caller self-destruct preset", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce({ preset: "7d" });
    await expect(patchSelfDestruct(ID, "7d")).resolves.toEqual({ preset: "7d" });
    expectCall(`/api/chats/${ID}/self-destruct`, "PATCH", { preset: "7d" });

    (backendFetch as jest.Mock).mockResolvedValueOnce({ preset: null });
    await expect(patchSelfDestruct(ID, null)).resolves.toEqual({ preset: null });
    expectCall(`/api/chats/${ID}/self-destruct`, "PATCH", { preset: null });
  });

  it("rejects malformed member payloads with a contract error", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([{ ...memberDto, role: "superuser" }]);
    await expect(getMembers(ID)).rejects.toMatchObject({ code: "CONTRACT_ERROR" });
  });
});
