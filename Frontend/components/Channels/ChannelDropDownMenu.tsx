import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { ThreeDotsIcon } from "@/utils/icons";
import AddSubscriber from "./AddSubscriber";
import { useState } from "react";
import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";
import ChannelSettings from "./ChannelSettings";
import GroupMembersList from "@/components/Groups/GroupMembersList";
import MuteNotification from "@/components/Groups/MuteNotification";
import DeleteChannel from "./DeleteChannel";
import EditMember from "./EditMember";
import LeaveChannel from "./LeaveChannel";
import DeleteMember from "./DeleteMember";
import InviteLink from "./InviteLink";

type channelDropMenuProps = {
    chatId: string;
    role: ManagedChatViewerRole;
};

export default function ChannelDropDownMenu({ chatId, role }: channelDropMenuProps) {
    const [isAddSubscriberOpen, setIsAddSubscriberOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isDeleteChannelOpen, setIsDeleteChannelOpen] = useState(false);
    const [isEditMemberOpen, setIsEditMemberOpen] = useState(false);
    const [isDeleteMemberOpen, setIsDeleteMemberOpen] = useState(false);
    const [isLeaveChannelOpen, setIsLeaveChannelOpen] = useState(false);
    const [isMembersListOpen, setIsMembersListOpen] = useState(false);
    const [isMuteNotificationsOpen, setIsMuteNotificationsOpen] = useState(false);
    const [isInviteOpen, setIsInviteOpen] = useState(false);

    const canManage = role === "admin" || role === "owner";
    const isMember = role !== "none";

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
                    {(role === "admin" || role === "owner") && (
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
                        <DropdownMenuItem onClick={() => setIsSettingsOpen(true)}>
                            Settings
                        </DropdownMenuItem>
                    )}
                    {canManage && (
                        <DropdownMenuItem onClick={() => setIsDeleteChannelOpen(true)}>
                            DeleteChannel
                        </DropdownMenuItem>
                    )}
                    {isMember && (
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
                <InviteLink
                    chatId={chatId}
                    isOpen={isInviteOpen}
                    onClose={() => setIsInviteOpen(false)}
                />
            </div>
        </>
    );
}
