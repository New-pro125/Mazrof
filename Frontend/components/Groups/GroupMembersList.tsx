import { useEffect } from "react";

import { useManagedChats } from "@/features/chat";
import { Button } from "@/shared/ui/button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/shared/ui/dialog";

interface GroupMembersDialogProps {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
}

export default function GroupMembersDialog({ chatId, isOpen, onClose }: GroupMembersDialogProps) {
    const { members, refreshMembers } = useManagedChats(chatId);

    useEffect(() => {
        if (isOpen) void refreshMembers();
    }, [isOpen, refreshMembers]);

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Group Members</DialogTitle>
                </DialogHeader>
                <div className="max-h-80 space-y-4 overflow-y-auto">
                    <ul className="space-y-2">
                        {members.map((member) => (
                            <li
                                key={member.userId}
                                className="rounded-md border bg-gray-100 p-2 dark:bg-gray-800"
                            >
                                {member.displayName}
                            </li>
                        ))}
                    </ul>
                </div>
                <DialogFooter>
                    <Button onClick={onClose} className="bg-blue-600">
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
