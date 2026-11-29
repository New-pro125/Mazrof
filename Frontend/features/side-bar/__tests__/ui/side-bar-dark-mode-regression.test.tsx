import { act, fireEvent, render, screen, within } from "@testing-library/react";

import { useSettingsPageType } from "@/features/settings";

import { SideBar } from "../../ui/containers/side-bar";

jest.mock(
  "next/image",
  () =>
    function MockImage(props: { alt?: string; src: string }) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img {...props} alt={props.alt ?? ""} />;
    },
);
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../ui/containers/chats-list", () => ({ ChatList: () => null }));
jest.mock("@/features/channels", () => ({ ChannelDialog: () => null }));
jest.mock("@/features/groups", () => ({ GroupDialog: () => null }));

const shellProps = {
  darkMode: false,
  setDarkMode: jest.fn(),
  showContacts: false,
  setShowContacts: jest.fn(),
  showGlobalSearch: false,
  setShowGlobalSearch: jest.fn(),
};

describe("SideBar dark mode across settings navigation", () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => {
      useSettingsPageType.setState({ settingPageName: null });
    });
    shellProps.setDarkMode.mockClear();
  });

  it("restores the toggled preference after the settings page closes", () => {
    render(<SideBar {...shellProps} />);

    fireEvent.click(within(screen.getByRole("banner")).getByRole("button"));
    fireEvent.click(screen.getByText("Light"));

    expect(localStorage.getItem("darkMode")).toBe("true");
    expect(shellProps.setDarkMode).toHaveBeenLastCalledWith(true);

    act(() => {
      useSettingsPageType.getState().setPageName("Personal Settings");
    });
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();

    act(() => {
      useSettingsPageType.getState().setPageName(null);
    });

    expect(localStorage.getItem("darkMode")).toBe("true");
    expect(shellProps.setDarkMode).toHaveBeenLastCalledWith(true);

    fireEvent.click(within(screen.getByRole("banner")).getByRole("button"));
    expect(screen.getByText("Night")).toBeInTheDocument();
    expect(screen.getByText("🌑")).toBeInTheDocument();
  });
});
