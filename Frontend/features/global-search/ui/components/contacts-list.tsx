"use client";

import type { GroupedContacts } from "../../domain/grouped-contacts";

export function ContactsList({
  groupedContacts,
}: {
  groupedContacts: GroupedContacts;
  setShowGlobalSearch: (value: boolean) => void;
  showGlobalSearch: boolean;
}) {
  const isEmpty =
    groupedContacts.users.length === 0 &&
    groupedContacts.groups.length === 0 &&
    groupedContacts.channels.length === 0;
  return (
    <div className="p-4 text-center text-gray-500 dark:text-gray-400">
      {isEmpty ? "No contacts found." : "Global search is not available yet."}
    </div>
  );
}
