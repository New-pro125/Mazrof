import { useState } from "react";

import {
  DarkMode,
  SetDarkMode,
  SetShowGlobalSearch,
  ShowGlobalSearch,
} from "@/shared/lib/shell-props";

import type { GroupedContacts } from "../../domain/grouped-contacts";
import { ContactsList } from "../components/contacts-list";
import { ContactsSearchBar } from "../components/contacts-search-bar";

type SideBarProp = {
  darkMode: DarkMode;
  setDarkMode: SetDarkMode;
  showGlobalSearch: ShowGlobalSearch;
  setShowGlobalSearch: SetShowGlobalSearch;
};

export function GlobalSearchSideBar(sideBarProp: SideBarProp) {
  const [groupedContacts, setGroupedContacts] = useState<GroupedContacts>({
    users: [],
    groups: [],
    channels: [],
  });

  function handleSearchResults(contacts: GroupedContacts) {
    setGroupedContacts(contacts); // Update the grouped contacts list
  }

  return (
    <div className="min-w-2/7 group relative min-h-screen w-3/12 max-w-full overflow-y-hidden bg-white py-2 pl-2 dark:bg-black md:block">
      <ContactsSearchBar {...sideBarProp} onSearch={handleSearchResults} />
      <ContactsList
        groupedContacts={groupedContacts}
        setShowGlobalSearch={sideBarProp.setShowGlobalSearch}
        showGlobalSearch={sideBarProp.showGlobalSearch}
      />
    </div>
  );
}
