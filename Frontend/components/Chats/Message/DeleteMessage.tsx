"use client";
import { useState } from "react";

import { Loader2 } from "lucide-react";

import { useChatActions } from "@/features/chat";
import { useMessageContext } from "@/provider/MessageProvider/MessageProvider";
import { Button } from "@/shared/ui/button";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/shared/ui/dialog";

function DeleteMessage() {
    const [isOpen, setIsOpen] = useState<boolean>(false);
    const [isDeleting, setIsDeleting] = useState<boolean>(false);
    const { id, chatId } = useMessageContext();
    const { deleteMessage } = useChatActions();

    const handleDelete = async () => {
        setIsDeleting(true);
        try {
            const result = await deleteMessage(chatId, id);
            if (result.ok) {
                setIsOpen(false);
            } else {
                throw new Error((result as { error: { message: string } }).error.message);
            }
        } catch (error) {
            console.error("Failed to delete the message.", error);
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" className="w-full font-medium hover:bg-gray-200">
                    Delete
                </Button>
            </DialogTrigger>
            <DialogContent className="bg-white dark:bg-gray-900 sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle className="text-2xl font-bold text-gray-900 dark:text-white">
                        Delete Message
                    </DialogTitle>
                    <p className="text-gray-700 dark:text-gray-300">
                        Are you sure you want to delete this message? This action cannot be undone.
                    </p>
                </DialogHeader>
                <DialogFooter className="mt-4">
                    <DialogClose asChild>
                        <Button
                            type="button"
                            variant="outline"
                            className="mr-2"
                            data-testid="delete-cancelButton"
                            disabled={isDeleting}
                        >
                            Cancel
                        </Button>
                    </DialogClose>
                    <Button
                        type="button"
                        onClick={handleDelete}
                        disabled={isDeleting}
                        className="bg-red-500 text-white hover:bg-red-600 dark:bg-red-700 dark:hover:bg-red-800"
                        data-testid="delete-confirmButton"
                    >
                        {isDeleting ? (
                            <>
                                <Loader2
                                    data-testid="loader"
                                    className="mr-2 h-4 w-4 animate-spin"
                                />
                                <span>Deleting...</span>
                            </>
                        ) : (
                            "Sure"
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default DeleteMessage;
