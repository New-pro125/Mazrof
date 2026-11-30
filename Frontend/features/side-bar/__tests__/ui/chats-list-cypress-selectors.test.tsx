/* eslint-disable react/display-name, testing-library/no-container, testing-library/no-node-access */
import { render } from "@testing-library/react";

import { ChatList } from "../../ui/containers/chats-list";

jest.mock("@/features/chat", () => ({
  ...jest.requireActual("@/features/chat"),
  useChats: jest.fn(),
  useChatStore: Object.assign(
    (selector: (state: unknown) => unknown) =>
      selector({ setSelectedChat: jest.fn(), messagesByChat: {} }),
    { getState: () => ({ setSelectedChat: jest.fn(), messagesByChat: {} }) },
  ),
}));
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer" }) }));
jest.mock("@/shared/ui/generated-avatar", () => ({
  GeneratedAvatar: ({ name }: { name: string }) => <span>{name}</span>,
}));

const CHAT = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
  type: "direct" as const,
  visibility: null,
  description: null,
  title: null,
  unreadCount: 0,
  participants: [],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

describe("ChatList Cypress selectors", () => {
  beforeEach(() => {
    const { useChats } = jest.requireMock("@/features/chat") as { useChats: jest.Mock };
    useChats.mockReturnValue([CHAT]);
  });

  it("exposes a stable Cypress hook on each chat row", () => {
    const { container } = render(<ChatList />);
    expect(container.querySelector('[data-test="chatList-chat"]')).toBeInTheDocument();
  });
});
