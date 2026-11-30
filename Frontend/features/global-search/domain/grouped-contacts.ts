import type { ChannelData } from "@/features/channels";
import type { GroupData } from "@/features/groups";

import type { SecondUser } from "./second-user";

export type GroupedContacts = {
  users: SecondUser[];
  groups: GroupData[];
  channels: ChannelData[];
};
