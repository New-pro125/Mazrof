import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  UploadingAlert,
  useFileInfo,
  useFileInput,
  useInputTextMessage,
  useIsMaxSizeError,
  useOpenAlert,
} from "@/features/chat";
import { toast } from "@/shared/ui/use-toast";

const mockSendMediaMessage = jest.fn();
const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));
jest.mock("@/features/settings", () => ({
  useSettings: (selector: (state: unknown) => unknown) =>
    selector({ storage: { maxLimitFileSize: 50 } }),
}));
jest.mock("../../../client/chat-store", () => ({
  useChatStore: (selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: { id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" } }),
}));
jest.mock("../../../client/hooks", () => ({
  useChatActions: () => ({ sendMediaMessage: mockSendMediaMessage }),
}));
jest.mock("../../../ui/containers/input-message/show-uploaded-files", () => ({
  ShowUploadedFiles: function MockShowUploadedFiles() {
    return <div>preview</div>;
  },
}));

describe("UploadingAlert", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useFileInput.setState({ uploadedFile: null, caption: "" });
    useInputTextMessage.setState({ textMessage: "" });
    useFileInfo.setState({ url: "", fileType: "" });
    useOpenAlert.setState({ isOpenAlert: false });
    useIsMaxSizeError.setState({ isMaxSize: false });
  });

  it("sends the chosen file with caption and clears the input state", async () => {
    const file = new File(["png"], "photo.png", { type: "image/png" });
    useFileInput.setState({ uploadedFile: file, caption: "hello" });
    useInputTextMessage.setState({ textMessage: "hello" });
    useFileInfo.setState({ url: "data:image/png;base64,AAA", fileType: "image" });
    useOpenAlert.setState({ isOpenAlert: true });

    render(<UploadingAlert />);
    await userEvent.click(screen.getByRole("button", { name: "SEND" }));

    await waitFor(() =>
      expect(mockSendMediaMessage).toHaveBeenCalledWith(
        CHAT_ID,
        file,
        { caption: "hello" },
        "data:image/png;base64,AAA",
      ),
    );
    expect(useFileInput.getState().uploadedFile).toBeNull();
    expect(useFileInput.getState().caption).toBe("");
    expect(useFileInfo.getState().url).toBe("");
    expect(toast).not.toHaveBeenCalled();
  });

  it("shows the provider upload limit in the size error", () => {
    useIsMaxSizeError.setState({ isMaxSize: true });
    useOpenAlert.setState({ isOpenAlert: true });

    render(<UploadingAlert />);

    expect(screen.getByText(/maximum size 50/)).toBeInTheDocument();
  });
});
