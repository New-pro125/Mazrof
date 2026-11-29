import { DarkMode, SetDarkMode, SetShowContacts, ShowContacts } from "@/shared/lib/shell-props";

import ContactsList from "./ContactsList";
import ContactsSearchBar from "./ContactsSearchBar";

type SideBarProp = {
  darkMode: DarkMode;
  setDarkMode: SetDarkMode;
  showContacts: ShowContacts;
  setShowContacts: SetShowContacts;
};
export default function ContactsSideBar(sideBarProp: SideBarProp) {
  return (
    <div className="min-w-2/7 group relative min-h-screen w-3/12 max-w-full overflow-y-hidden bg-white py-2 pl-2 dark:bg-black md:block">
      <ContactsSearchBar {...sideBarProp} />
      <ContactsList />
    </div>
  );
}
