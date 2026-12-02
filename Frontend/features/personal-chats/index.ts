import { createElement } from "react";

import { InfoChatBar, useChatStore } from "@/features/chat";

import { PersonalDropDownMenu } from "./ui/components/personal-drop-down-menu";

function PersonalDropMenuSlot() {
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);

  return chatId ? createElement(PersonalDropDownMenu, { chatId }) : null;
}

InfoChatBar.PersonalDrop = createElement(PersonalDropMenuSlot);

export { PersonalChat } from "./ui/containers/personal-chat";
export { PersonalDropDownMenu } from "./ui/components/personal-drop-down-menu";
