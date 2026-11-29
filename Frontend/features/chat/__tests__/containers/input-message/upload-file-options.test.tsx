import { screen, render, waitFor, fireEvent } from "@testing-library/react";

import { UploadFilesOption } from "@/features/chat";
import { SettingsProvider, type SettingsSnapshot } from "@/features/settings";

const mockIsOpen = jest.fn();
const mockCompressMedia = jest.fn();
const mockConvertFile = jest.fn();
const mockSetIsMaxSize = jest.fn();
jest.mock("../../../client/input-message-media", () => ({
  ...jest.requireActual("../../../client/input-message-media"),
  compressMedia: () => mockCompressMedia(),
  convertFileToImageVideo: (...args: unknown[]) => mockConvertFile(...args),
}));
jest.mock("../../../client/input-message-store", () => ({
  ...jest.requireActual("../../../client/input-message-store"),
  useFileInput: () => ({ setUploadedFile: jest.fn() }),
  useIsMaxSizeError: () => ({ setIsMaxSize: mockSetIsMaxSize }),
  useOpenAlert: () => ({ setIsOpenAlert: mockIsOpen }),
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
    mockCompressMedia.mockReset();
    mockIsOpen.mockReset();
    mockConvertFile.mockReset();
    mockSetIsMaxSize.mockReset();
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
      mockCompressMedia.mockReturnValue(tooLarge);
      renderOptions();
      fireEvent.change(screen.getByTestId("Compress Media"), {
        target: { files: [new File(["x"], "raw.mp4", { type: "video/mp4" })] },
      });
      await waitFor(() => {
        expect(mockSetIsMaxSize).toHaveBeenCalledWith(true);
      });
      expect(mockIsOpen).toHaveBeenCalledWith(true);
      expect(mockConvertFile).not.toHaveBeenCalled();
    });

    it("accepts a compressed file below the provider's first-selection limit", async () => {
      const allowed = fileWithSize(10 * 1024 * 1024);
      mockCompressMedia.mockReturnValue(allowed);
      renderOptions();
      fireEvent.change(screen.getByTestId("Compress Media"), {
        target: { files: [new File(["x"], "raw.mp4", { type: "video/mp4" })] },
      });
      await waitFor(() => {
        expect(mockConvertFile).toHaveBeenCalledWith(
          allowed,
          expect.any(Function),
          expect.any(Function),
          expect.any(Function),
        );
      });
      expect(mockSetIsMaxSize).not.toHaveBeenCalled();
    });

    it("gates a directly chosen file with the provider's limit", async () => {
      const tooLarge = fileWithSize(30 * 1024 * 1024);
      renderOptions(20);
      fireEvent.change(screen.getByTestId("Photo or Video"), {
        target: { files: [tooLarge] },
      });
      expect(mockSetIsMaxSize).toHaveBeenCalledWith(true);
      expect(mockIsOpen).toHaveBeenCalledWith(true);
      expect(mockConvertFile).not.toHaveBeenCalled();
    });
  });
});
