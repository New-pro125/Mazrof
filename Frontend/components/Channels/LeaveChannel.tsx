import { useState } from "react";

import { useManagedChats } from "@/features/chat";
import { Button } from "@/shared/ui/button";
import {
    Dialog,
    DialogContent,
    DialogTrigger,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogClose,
} from "@/shared/ui/dialog";

type LeaveChannelProps = {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
};

export default function LeaveChannel({ chatId, isOpen, onClose }: LeaveChannelProps) {
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const { leaveChat } = useManagedChats(chatId);
    const handleLeave = async () => {
        setIsSubmitting(true);
        setError(null);

        try {
            const result = await leaveChat(chatId);
            if ("error" in result) {
                setError(result.error.message);
            } else {
                onClose();
            }
        } catch (err) {
            setError(`An unexpected error occurred: ${err}. Please try again later.`);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogTrigger asChild>
                <Button className="bg-red-500 text-white hover:bg-red-600 dark:bg-red-700 dark:hover:bg-red-800">
                    Leave Channel
                </Button>
            </DialogTrigger>
            <DialogContent aria-describedby="leave-channel-description">
                <DialogHeader>
                    <DialogTitle>Leave Channel</DialogTitle>
                    <p id="leave-channel-description" className="text-sm text-gray-500">
                        Are you sure you want to leave this channel?
                    </p>
                </DialogHeader>

                {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

                <DialogFooter>
                    <DialogClose asChild>
                        <Button type="button" variant="outline" className="mr-2">
                            Cancel
                        </Button>
                    </DialogClose>
                    <Button
                        type="button"
                        onClick={handleLeave}
                        disabled={isSubmitting}
                        className="w-full bg-red-500 text-white hover:bg-red-600 dark:bg-red-700 dark:hover:bg-red-800"
                    >
                        {isSubmitting ? "Leaving..." : "Leave"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
