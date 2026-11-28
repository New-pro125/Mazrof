import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ManagedComposer from "@/components/Chats/ManagedComposer";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";

jest.mock("@/components/Chats/InputMessage/InputMessage", () => ({
  __esModule: true,
  default: ({ placeHolder }: { placeHolder: string }) => <input placeholder={placeHolder} />,
}));
jest.mock("@/features/chat", () => {
  const { chatIdDtoSchema } = jest.requireActual("@/features/chat/contract/chat.dto");
  const sendMessageAction = jest.fn();
  return {
    __mockSendMessageAction: sendMessageAction,
    chatIdDtoSchema,
    useChatStore: (selector: (state: unknown) => unknown) =>
      selector({ selectedChatRoom: null, messagesByChat: {} }),
    useManagedChats: () => ({ members: [] }),
    sendMessageAction,
  };
});
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer" }) }));

const { __mockSendMessageAction: mockSendMessageAction } = jest.requireMock("@/features/chat");

describe("ManagedComposer", () => {
  beforeEach(() => mockSendMessageAction.mockResolvedValue({ ok: true, data: {} }));

  it("sends replies with a parent message id for channel subscribers", async () => {
    const user = userEvent.setup();
    render(<ManagedComposer chatId={CHAT_ID} chatType="channel" viewerRole="subscriber" />);
    expect(screen.getByText("Reply only")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Message")).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Reply to message ID"), MESSAGE_ID);
    await user.type(screen.getByPlaceholderText("Reply"), "Thanks");
    await user.click(screen.getByRole("button", { name: "Reply" }));
    expect(mockSendMessageAction).toHaveBeenCalledWith({
      chatId: CHAT_ID,
      body: "Thanks",
      replyToMessageId: MESSAGE_ID,
    });
  });

  it("renders the normal composer for group members", () => {
    render(<ManagedComposer chatId={CHAT_ID} chatType="group" viewerRole="member" />);
    expect(screen.getByPlaceholderText("Message")).toBeInTheDocument();
    expect(screen.queryByText("Reply only")).not.toBeInTheDocument();
  });

  it("waits for the viewer role before showing a composer", () => {
    render(<ManagedComposer chatId={CHAT_ID} chatType="channel" viewerRole="none" />);
    expect(screen.getByText("Checking permissions...")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Message")).not.toBeInTheDocument();
  });
});
