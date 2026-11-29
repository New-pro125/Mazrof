import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ManagedComposer } from "@/features/chat";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";

jest.mock("@/features/chat", () => ({
  ...jest.requireActual("@/features/chat"),
}));
jest.mock("../../ui/containers/input-message/input-message", () => ({
  InputMessage: ({ placeHolder }: { placeHolder: string }) => <input placeholder={placeHolder} />,
}));
jest.mock("../../client/hooks", () => {
  const sendMessageAction = jest.fn();
  return {
    ...jest.requireActual("../../client/hooks"),
    __mockSendMessageAction: sendMessageAction,
    sendMessageAction,
  };
});
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer" }) }));

const { __mockSendMessageAction: mockSendMessageAction } = jest.requireMock("../../client/hooks");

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
