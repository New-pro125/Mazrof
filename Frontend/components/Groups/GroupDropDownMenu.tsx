import { useState } from "react";

import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { ThreeDotsIcon } from "@/utils/icons";

import AddMember from "./AddMember";
import DeleteGroup from "./DeleteGroup";
import DeleteMember from "./DeleteMember";
import EditMember from "./EditMember";
import GroupMembersList from "./GroupMembersList";
import GroupSettings from "./GroupSettings";
import LeaveGroup from "./LeaveGroup";
import MuteNotification from "./MuteNotification";

type groupDropMenuProps = {
    chatId: string;
    role: ManagedChatViewerRole;
};

export default function GroupDropDownMenu({ chatId, role }: groupDropMenuProps) {
    const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isDeleteGroupOpen, setIsDeleteGroupOpen] = useState(false);
    const [isEditMemberOpen, setIsEditMemberOpen] = useState(false);
    const [isDeleteMemberOpen, setIsDeleteMemberOpen] = useState(false);
    const [isLeaveGroupOpen, setIsLeaveGroupOpen] = useState(false);
    const [isMembersListOpen, setIsMembersListOpen] = useState(false);
    const [isMuteNotificationsOpen, setIsMuteNotificationsOpen] = useState(false);

    const canManage = role === "owner";
    const isMember = role !== "none";
    const canLeave = isMember && !canManage;

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger>
                    <ThreeDotsIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="dark:bg-black dark:text-white">
                    {canManage && (
                        <DropdownMenuItem onClick={() => setIsAddMemberOpen(true)}>
                            Add Member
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
                            List of Group Members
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
                        <DropdownMenuItem onClick={() => setIsDeleteGroupOpen(true)}>
                            Delete Group
                        </DropdownMenuItem>
                    )}
                    {canLeave && (
                        <DropdownMenuItem onClick={() => setIsLeaveGroupOpen(true)}>
                            Leave Group
                        </DropdownMenuItem>
                    )}
                    {canManage && <DropdownMenuItem>Send Announcement</DropdownMenuItem>}
                    <DropdownMenuItem>Forward Message</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <div className="hidden">
                <AddMember
                    chatId={chatId}
                    isOpen={isAddMemberOpen}
                    onClose={() => setIsAddMemberOpen(false)}
                />
                <GroupSettings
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
                <DeleteGroup
                    chatId={chatId}
                    isOpen={isDeleteGroupOpen}
                    onClose={() => setIsDeleteGroupOpen(false)}
                />
                <EditMember
                    chatId={chatId}
                    isOpen={isEditMemberOpen}
                    onClose={() => setIsEditMemberOpen(false)}
                />
                <LeaveGroup
                    chatId={chatId}
                    isOpen={isLeaveGroupOpen}
                    onClose={() => setIsLeaveGroupOpen(false)}
                />
            </div>
        </>
    );
}
