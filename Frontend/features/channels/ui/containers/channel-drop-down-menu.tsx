import { useState } from "react";

import type { ManagedChatViewerRole } from "@/features/chat";
import { GroupMembersList, MuteNotification } from "@/features/groups";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { ThreeDotsIcon } from "@/shared/ui/icons";

import { AddSubscriber } from "./add-subscriber";
import { ChannelSettings } from "./channel-settings";
import { DeleteChannel } from "./delete-channel";
import { DeleteMember } from "./delete-member";
import { EditMember } from "./edit-member";
import { InviteLinkDialog as InviteLink } from "./invite-link";
import { LeaveChannel } from "./leave-channel";

type channelDropMenuProps = {
  chatId: string;
  role: ManagedChatViewerRole;
};

export function ChannelDropDownMenu({ chatId, role }: channelDropMenuProps) {
  const [isAddSubscriberOpen, setIsAddSubscriberOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDeleteChannelOpen, setIsDeleteChannelOpen] = useState(false);
  const [isEditMemberOpen, setIsEditMemberOpen] = useState(false);
  const [isDeleteMemberOpen, setIsDeleteMemberOpen] = useState(false);
  const [isLeaveChannelOpen, setIsLeaveChannelOpen] = useState(false);
  const [isMembersListOpen, setIsMembersListOpen] = useState(false);
  const [isMuteNotificationsOpen, setIsMuteNotificationsOpen] = useState(false);
  const [isInviteOpen, setIsInviteOpen] = useState(false);

  const canManage = role === "owner";
  const isMember = role !== "none";
  const canLeave = isMember && !canManage;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>
          <ThreeDotsIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {canManage && (
            <DropdownMenuItem onClick={() => setIsAddSubscriberOpen(true)}>
              Add Subscriber
            </DropdownMenuItem>
          )}
          {canManage && (
            <DropdownMenuItem onClick={() => setIsInviteOpen(true)}>
              Show Invite Link
            </DropdownMenuItem>
          )}
          {canManage && (
            <DropdownMenuItem onClick={() => setIsEditMemberOpen(true)}>
              Edit Member
            </DropdownMenuItem>
          )}
          {canManage && (
            <DropdownMenuItem onClick={() => setIsDeleteMemberOpen(true)}>
              Delete Member
            </DropdownMenuItem>
          )}
          {isMember && (
            <DropdownMenuItem onClick={() => setIsMembersListOpen(true)}>
              List of Channel Members
            </DropdownMenuItem>
          )}
          {isMember && (
            <DropdownMenuItem onClick={() => setIsMuteNotificationsOpen(true)}>
              Mute Notifications
            </DropdownMenuItem>
          )}
          {canManage && (
            <DropdownMenuItem onClick={() => setIsSettingsOpen(true)}>Settings</DropdownMenuItem>
          )}
          {canManage && (
            <DropdownMenuItem onClick={() => setIsDeleteChannelOpen(true)}>
              DeleteChannel
            </DropdownMenuItem>
          )}
          {canLeave && (
            <DropdownMenuItem onClick={() => setIsLeaveChannelOpen(true)}>
              Leave Channel
            </DropdownMenuItem>
          )}
          <DropdownMenuItem>Forward Message</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="hidden">
        <AddSubscriber
          chatId={chatId}
          isOpen={isAddSubscriberOpen}
          onClose={() => setIsAddSubscriberOpen(false)}
        />
        <ChannelSettings
          chatId={chatId}
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
        />
        <GroupMembersList
          chatId={chatId}
          isOpen={isMembersListOpen}
          onClose={() => setIsMembersListOpen(false)}
        />
        <MuteNotification
          chatId={chatId}
          isOpen={isMuteNotificationsOpen}
          onClose={() => setIsMuteNotificationsOpen(false)}
        />
        <DeleteMember
          chatId={chatId}
          isOpen={isDeleteMemberOpen}
          onClose={() => setIsDeleteMemberOpen(false)}
        />
        <DeleteChannel
          chatId={chatId}
          isOpen={isDeleteChannelOpen}
          onClose={() => setIsDeleteChannelOpen(false)}
        />
        <EditMember
          chatId={chatId}
          isOpen={isEditMemberOpen}
          onClose={() => setIsEditMemberOpen(false)}
        />
        <LeaveChannel
          chatId={chatId}
          isOpen={isLeaveChannelOpen}
          onClose={() => setIsLeaveChannelOpen(false)}
        />
        <InviteLink chatId={chatId} isOpen={isInviteOpen} onClose={() => setIsInviteOpen(false)} />
      </div>
    </>
  );
}
