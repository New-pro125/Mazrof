"use client";

import type { ChannelData } from "@/features/channels";
import type { GroupData } from "@/features/groups";
import type { SecondUser } from "@/types/user";

export default function ContactsList({
  groupedContacts,
}: {
  groupedContacts: { users: SecondUser[]; groups: GroupData[]; channels: ChannelData[] };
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
