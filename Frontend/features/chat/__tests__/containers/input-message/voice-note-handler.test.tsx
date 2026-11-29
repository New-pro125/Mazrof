import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { VoiceNoteHandler } from "@/features/chat";
import { useIsRecording } from "@/features/chat/client/input-message-store";

const mockSendMediaMessage = jest.fn();
const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));
jest.mock("../../../client/chat-store", () => ({
  useChatStore: (selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: { id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" } }),
}));
jest.mock("../../../client/hooks", () => ({
  useChatActions: () => ({ sendMediaMessage: mockSendMediaMessage }),
}));

class MockMediaRecorder {
  static instances: MockMediaRecorder[] = [];
  readonly stream = { getTracks: () => [{ stop: jest.fn() }] };
  ondataavailable?: (event: { data: BlobPart[] }) => void;
  onstop?: () => void;
  readonly start = jest.fn();
  readonly stop = jest.fn(() => {
    this.ondataavailable?.({ data: [new Blob(["audio"], { type: "audio/ogg; codecs=opus" })] });
    this.onstop?.();
  });

  constructor() {
    MockMediaRecorder.instances.push(this);
  }
}

describe("VoiceNoteHandler", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: jest.fn(() => "blob:voice-note"),
    });
    jest.useFakeTimers();
    MockMediaRecorder.instances.length = 0;
    useIsRecording.setState({ isRecording: false });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [] }) },
    });
    (global as unknown as { MediaRecorder: unknown }).MediaRecorder = MockMediaRecorder;
  });

  afterEach(() => jest.useRealTimers());

  it("sends a recording with elapsed duration and clears the preview", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(<VoiceNoteHandler />);

    await user.click(screen.getByTestId("start-recording"));
    await waitFor(() => expect(MockMediaRecorder.instances).toHaveLength(1));
    act(() => jest.advanceTimersByTime(2000));
    await user.click(screen.getByTestId("stop-recording"));
    expect(await screen.findByTestId("send-voice-note")).toBeInTheDocument();
    await user.click(screen.getByTestId("send-voice-note"));

    await waitFor(() => expect(mockSendMediaMessage).toHaveBeenCalledTimes(1));
    const [chatId, file, metadata] = mockSendMediaMessage.mock.calls[0];
    expect(chatId).toBe(CHAT_ID);
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("voice-note.ogg");
    expect(metadata).toEqual({ durationMs: 2000 });
    expect(await screen.findByTestId("start-recording")).toBeInTheDocument();
  });

  it("locks the voice preview while the send is in flight", async () => {
    let resolveSend!: () => void;
    mockSendMediaMessage.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSend = resolve;
        }),
    );
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(<VoiceNoteHandler />);

    await user.click(screen.getByTestId("start-recording"));
    await waitFor(() => expect(MockMediaRecorder.instances).toHaveLength(1));
    await user.click(screen.getByTestId("stop-recording"));
    const sendButton = await screen.findByTestId("send-voice-note");
    await user.click(sendButton);
    await waitFor(() => expect(mockSendMediaMessage).toHaveBeenCalledTimes(1));

    const deleteButton = screen.getAllByRole("button")[1];
    expect(deleteButton).toBeDisabled();
    expect(screen.queryByTestId("start-recording")).not.toBeInTheDocument();

    await act(async () => resolveSend());
    expect(await screen.findByTestId("start-recording")).toBeInTheDocument();
  });
});
