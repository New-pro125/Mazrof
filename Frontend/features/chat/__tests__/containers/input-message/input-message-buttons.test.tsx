import { screen, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { InputMessageButtons } from "@/features/chat";

const mockText = jest.fn();
const mockRecording = jest.fn();

jest.mock("../../../client/chat-store", () => ({
  useChatStore: (selector: (state: { selectedChatRoom: { id: string } | null }) => unknown) =>
    selector({ selectedChatRoom: { id: "chat-1" } }),
}));
jest.mock("../../../client/hooks", () => ({
  useChatActions: () => ({ sendMessage: jest.fn().mockResolvedValue({ ok: true, data: {} }) }),
}));
jest.mock("../../../client/input-message-store", () => ({
  useInputTextMessage: () => mockText(),
  useIsRecording: () => mockRecording(),
}));

describe("Input Message Buttons", () => {
  beforeEach(() => {
    mockText.mockReset();
    mockRecording.mockReset();
  });
  describe("Render", () => {
    it("should render sendMsIcon when there is a text ", () => {
      mockText.mockReturnValue({ textMessage: "message" });
      mockRecording.mockReturnValue({ isRecording: false });
      render(<InputMessageButtons />);
      const sendIcon = screen.getByTestId("sendMsIcon");
      expect(sendIcon).toBeInTheDocument();
    });
  });
  describe("Functionality", () => {
    it("should call setText when click on send message button", async () => {
      const setTextMessageMock = jest.fn();
      mockText.mockReturnValue({
        textMessage: "message",
        setTextMessage: setTextMessageMock,
      });
      mockRecording.mockReturnValue({ isRecording: false });
      render(<InputMessageButtons />);
      const sendIcon = screen.getByTestId("sendMsIcon");
      await userEvent.click(sendIcon);
      await waitFor(() => {
        expect(setTextMessageMock).toHaveBeenCalledWith("");
      });
    });
  });
});
