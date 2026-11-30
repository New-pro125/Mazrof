import { DarkMode, SetDarkMode, SetShowContacts, ShowContacts } from "@/shared/lib/shell-props";

import { ContactsList } from "../components/contacts-list";
import { ContactsSearchBar } from "../components/contacts-search-bar";

type SideBarProp = {
  darkMode: DarkMode;
  setDarkMode: SetDarkMode;
  showContacts: ShowContacts;
  setShowContacts: SetShowContacts;
};
export function ContactsSideBar(sideBarProp: SideBarProp) {
  return (
    <div className="min-w-2/7 group relative min-h-screen w-3/12 max-w-full overflow-y-hidden bg-white py-2 pl-2 dark:bg-black md:block">
      <ContactsSearchBar {...sideBarProp} />
      <ContactsList />
    </div>
  );
}
