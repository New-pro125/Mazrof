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

type DeleteChannelProps = {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
};

export default function DeleteChannel({ chatId, isOpen, onClose }: DeleteChannelProps) {
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const { deleteChat } = useManagedChats(chatId);
    const handleDelete = async () => {
        setIsSubmitting(true);
        setError(null);

        try {
            const result = await deleteChat(chatId);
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
                    Delete Channel
                </Button>
            </DialogTrigger>
            <DialogContent aria-describedby="delete-channel-description">
                <DialogHeader>
                    <DialogTitle>Delete Channel</DialogTitle>
                    <p id="delete-channel-description" className="text-sm text-gray-500">
                        Are you sure you want to delete this channel? This action is irreversible.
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
                        onClick={handleDelete}
                        disabled={isSubmitting}
                        className="w-full bg-red-500 text-white hover:bg-red-600 dark:bg-red-700 dark:hover:bg-red-800"
                    >
                        {isSubmitting ? "Deleting..." : "Delete"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
