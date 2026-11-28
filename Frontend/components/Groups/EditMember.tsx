import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm, SubmitHandler } from "react-hook-form";
import { z } from "zod";

import { useManagedChats } from "@/features/chat";
import { Button } from "@/shared/ui/button";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogClose,
} from "@/shared/ui/dialog";


const memberSchema = z.object({
    userId: z.string().min(1, "Please select a member to edit."),
    role: z.enum(["admin", "member"]),
});

type MemberFormInputs = z.infer<typeof memberSchema>;

type EditMemberProps = {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
};

export default function EditMember({ chatId, isOpen, onClose }: EditMemberProps) {
    const { members, setMemberRole, refreshMembers } = useManagedChats(chatId);
    const [globalError, setError] = useState<string | null>(null);

    const {
        handleSubmit,
        formState: { isSubmitting },
        reset,
        setValue,
        watch,
    } = useForm<MemberFormInputs>({
        resolver: zodResolver(memberSchema),
        defaultValues: { userId: "", role: "member" },
    });

    const selectedUserId = watch("userId");

    useEffect(() => {
        const selectedMember = members.find((member) => member.userId === selectedUserId);
        if (selectedMember) {
            setValue("role", selectedMember.role === "admin" ? "admin" : "member");
        }
    }, [selectedUserId, members, setValue]);

    useEffect(() => {
        if (isOpen) void refreshMembers();
    }, [isOpen, refreshMembers]);

    const editableMembers = members.filter((member) => member.role !== "owner");

    const onSubmit: SubmitHandler<MemberFormInputs> = async ({ role, userId }) => {
        try {
            const selectedMember = members.find((member) => member.userId === userId);
            if (!selectedMember) {
                setError("The selected member is no longer available.");
                return;
            }
            if (selectedMember.role === "owner") {
                setError("The owner's role cannot be edited.");
                return;
            }
            const result = await setMemberRole(chatId, userId, role === "admin");
            if ("error" in result) {
                setError(result.error.message);
                return;
            }
            reset();
            onClose();
        } catch {
            setError("An unexpected error occurred.");
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="bg-white dark:bg-gray-900 sm:max-w-[425px]">
                <DialogHeader>
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                        Edit Member
                    </h2>
                </DialogHeader>
                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <div>
                        <p className="mb-2 text-gray-600 dark:text-gray-300">
                            Select a user:
                        </p>
                        <div className="space-y-2">
                            {editableMembers.map((member) => (
                                <div key={member.userId} className="flex items-center">
                                    <input
                                        type="radio"
                                        id={`member-${member.userId}`}
                                        checked={selectedUserId === member.userId}
                                        onChange={() => setValue("userId", member.userId)}
                                        className="mr-2"
                                    />
                                    <label
                                        htmlFor={`member-${member.userId}`}
                                        className="text-gray-800 dark:text-gray-200"
                                    >
                                        {member.displayName}
                                    </label>
                                </div>
                            ))}
                        </div>
                    </div>
                    {selectedUserId && (
                        <div>
                            <p className="mb-2 text-gray-600 dark:text-gray-300">Role:</p>
                            <div className="space-x-4">
                                <label>
                                    <input
                                        type="radio"
                                        value="admin"
                                        checked={watch("role") === "admin"}
                                        onChange={() => setValue("role", "admin")}
                                    />
                                    Admin
                                </label>
                                <label>
                                    <input
                                        type="radio"
                                        value="member"
                                        checked={watch("role") === "member"}
                                        onChange={() => setValue("role", "member")}
                                    />
                                    Member
                                </label>
                            </div>
                        </div>
                    )}
                    {globalError && <p className="text-sm text-red-500">{globalError}</p>}
                    <DialogFooter className="mt-4">
                        <DialogClose asChild>
                            <Button type="button" variant="outline" className="mr-2">
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={isSubmitting}
                            className="bg-blue-500 text-white hover:bg-blue-600 dark:bg-blue-700 dark:hover:bg-blue-800"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Saving...
                                </>
                            ) : (
                                "Save"
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
