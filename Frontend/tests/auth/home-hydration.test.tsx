import { render, waitFor } from "@testing-library/react";

import Home from "@/app/page";
import { getViewerAction } from "@/features/auth";
import { useWhoAmI } from "@/store/user";

jest.mock("@/features/auth", () => ({ getViewerAction: jest.fn() }));
jest.mock("@/features/chat", () => ({
  ChatSyncProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/store/user", () => ({ useWhoAmI: jest.fn() }));
jest.mock("next/navigation", () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));
jest.mock("@/components/Chats/ChatRoom", () => () => null);
jest.mock("@/components/Chats/Message/MessageLoading", () => () => null);
jest.mock("@/components/Contacts/ContactsSideBar", () => () => null);
jest.mock("@/components/GlobalSearch/GlobalSearchSideBar", () => () => null);
jest.mock("@/features/settings", () => ({ SettingsContainer: () => null }));
jest.mock("@/components/SideBar/SideBar", () => () => null);

describe("home hydration", () => {
  it("writes the UUID string into the legacy store unchanged (Review Focus #5)", async () => {
    const id = "01954c80-7c3a-7f42-9c2e-3f1c9d4a7b60";
    (getViewerAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { id, email: "a@b.test" },
    });
    const setWhoAmI = jest.fn();
    (useWhoAmI as unknown as jest.Mock).mockReturnValue({ user: null, setWhoAmI });

    render(<Home />);

    await waitFor(() => expect(setWhoAmI).toHaveBeenCalledWith({ user: { id, userType: "user" } }));
  });
});
