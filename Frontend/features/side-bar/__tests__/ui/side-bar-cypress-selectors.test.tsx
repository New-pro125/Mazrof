/* eslint-disable react/display-name, @next/next/no-img-element, testing-library/no-container, testing-library/no-node-access */
import { render } from "@testing-library/react";

import { SideBar } from "../../ui/containers/side-bar";

jest.mock("next/image", () => (props: { alt?: string; src: string }) => (
  <img {...props} alt={props.alt ?? ""} />
));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/features/chat", () => ({
  ...jest.requireActual("@/features/chat"),
  useChatStore: Object.assign(
    (selector: (state: unknown) => unknown) =>
      selector({ selectedChatRoom: null, messagesByChat: {} }),
    { getState: () => ({ selectedChatRoom: null, messagesByChat: {} }) },
  ),
  useChats: () => [],
}));
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer" }) }));
jest.mock("@/features/settings", () => ({
  useSettingsPageType: () => ({ settingPageName: null }),
}));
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

it("keeps the Cypress-facing data-test attributes", () => {
  const { container } = render(<SideBar {...shellProps} />);
  expect(container.querySelector('[data-test="sidebar"]')).toBeInTheDocument();
  expect(container.querySelector('[data-test="sidebar-searchbar"]')).toBeInTheDocument();
  expect(container.querySelector('[data-test="newChatButton"]')).toBeInTheDocument();
});
