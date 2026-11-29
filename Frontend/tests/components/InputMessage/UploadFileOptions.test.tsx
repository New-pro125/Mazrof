import { screen, render, waitFor, fireEvent } from "@testing-library/react";

import UploadFilesOption from "@/components/Chats/InputMessage/UploadFileOptions";
import { SettingsProvider, type SettingsSnapshot } from "@/features/settings";

const isOpenMock = jest.fn();
const compressMediaMock = jest.fn();
const convertFileMock = jest.fn();
const setIsMaxSizeMock = jest.fn();
jest.mock("../../../store/inputMessage", () => ({
  ...jest.requireActual("../../../store/inputMessage"), // Keep all real functions from inputMessage
  useOpenAlert: () => ({ setIsOpenAlert: isOpenMock }),
  useFileInput: () => ({ setUploadedFile: jest.fn() }),
  useIsMaxSizeError: () => ({ setIsMaxSize: setIsMaxSizeMock }),
}));
jest.mock("../../../utils/inputMessage", () => ({
  ...jest.requireActual("../../../utils/inputMessage"), // Keep all real functions from inputMessage
  compressMedia: () => compressMediaMock(),
  convertFileToImageVideo: (...args: unknown[]) => convertFileMock(...args),
}));
// Mock the next/router module
jest.mock("next/navigation", () => ({
  useRouter: jest.fn().mockReturnValue({
    route: "/",
    pathname: "",
    push: jest.fn(),
  }),
}));

function fileWithSize(size: number) {
  const file = new File(["file content"], "clip.mp4", { type: "video/mp4" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function snapshot(maxLimitFileSize: number): SettingsSnapshot {
  return {
    viewer: {
      id: "20",
      email: "user@example.com",
      displayName: "User",
      username: "user",
      bio: null,
      phone: null,
      avatarKey: null,
      avatarUrl: null,
      avatarUrlExpiresAt: null,
      pendingEmail: null,
      emailVerifiedAt: null,
    },
    privacy: {
      profilePhotoVisibility: "everyone",
      lastSeenVisibility: "everyone",
      storiesVisibility: "everyone",
      readReceiptsEnabled: true,
    },
    blockedUsers: [],
    sessions: [],
    storage: { autoDownloadSizeLimit: 20, maxLimitFileSize },
  };
}

function renderOptions(maxLimitFileSize = 20) {
  return render(
    <SettingsProvider initial={snapshot(maxLimitFileSize)}>
      <UploadFilesOption />
    </SettingsProvider>,
  );
}

describe("Upload File Options", () => {
  beforeEach(() => {
    compressMediaMock.mockReset();
    isOpenMock.mockReset();
    convertFileMock.mockReset();
    setIsMaxSizeMock.mockReset();
  });
  describe("Render", () => {
    it("should render Compress Media field ", () => {
      renderOptions();
      const compressMediaFiled = screen.getByTestId("Compress Media");
      expect(compressMediaFiled).toBeInTheDocument();
    });
    it("should render Photo or Video field ", () => {
      renderOptions();
      const photoOrVideo = screen.getByTestId("Photo or Video");
      expect(photoOrVideo).toBeInTheDocument();
    });
    it("should render Document field ", () => {
      renderOptions();
      const document = screen.getByTestId("Document");
      expect(document).toBeInTheDocument();
    });
  });
  describe("Functionality", () => {
    it("rejects a compressed file above the provider's first-selection limit", async () => {
      const tooLarge = fileWithSize(30 * 1024 * 1024);
      compressMediaMock.mockReturnValue(tooLarge);
      renderOptions();
      fireEvent.change(screen.getByTestId("Compress Media"), {
        target: { files: [new File(["x"], "raw.mp4", { type: "video/mp4" })] },
      });
      await waitFor(() => {
        expect(setIsMaxSizeMock).toHaveBeenCalledWith(true);
      });
      expect(isOpenMock).toHaveBeenCalledWith(true);
      expect(convertFileMock).not.toHaveBeenCalled();
    });

    it("accepts a compressed file below the provider's first-selection limit", async () => {
      const allowed = fileWithSize(10 * 1024 * 1024);
      compressMediaMock.mockReturnValue(allowed);
      renderOptions();
      fireEvent.change(screen.getByTestId("Compress Media"), {
        target: { files: [new File(["x"], "raw.mp4", { type: "video/mp4" })] },
      });
      await waitFor(() => {
        expect(convertFileMock).toHaveBeenCalledWith(
          allowed,
          expect.any(Function),
          expect.any(Function),
          expect.any(Function),
        );
      });
      expect(setIsMaxSizeMock).not.toHaveBeenCalled();
    });

    it("gates a directly chosen file with the provider's limit", async () => {
      const tooLarge = fileWithSize(30 * 1024 * 1024);
      renderOptions(20);
      fireEvent.change(screen.getByTestId("Photo or Video"), {
        target: { files: [tooLarge] },
      });
      expect(setIsMaxSizeMock).toHaveBeenCalledWith(true);
      expect(isOpenMock).toHaveBeenCalledWith(true);
      expect(convertFileMock).not.toHaveBeenCalled();
    });
  });
});
