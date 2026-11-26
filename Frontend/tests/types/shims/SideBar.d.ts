import type { ComponentType } from "react";

declare const SideBar: ComponentType<{
    darkMode: boolean;
    setDarkMode: (value: boolean) => void;
    showContacts: boolean;
    setShowContacts: (value: boolean) => void;
    showGlobalSearch: boolean;
    setShowGlobalSearch: (value: boolean) => void;
}>;

export default SideBar;
