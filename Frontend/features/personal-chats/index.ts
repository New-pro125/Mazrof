import { createElement } from "react";

import { InfoChatBar } from "@/features/chat";

import { PersonalDropDownMenu } from "./ui/components/personal-drop-down-menu";

InfoChatBar.PersonalDrop = createElement(PersonalDropDownMenu);

export { PersonalChat } from "./ui/containers/personal-chat";
export { PersonalDropDownMenu } from "./ui/components/personal-drop-down-menu";
