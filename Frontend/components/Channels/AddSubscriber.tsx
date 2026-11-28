import { useEffect } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm, SubmitHandler } from "react-hook-form";
import { z } from "zod";

import { useManagedChats } from "@/features/chat";
import { memberRefSchema } from "@/features/chat/contract/managed-chat.inputs";
import { Button } from "@/shared/ui/button";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogClose,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";



const memberSchema = z.object({
    members: z.string().trim().min(1, "Enter at least one member reference."),
});

type memberFormInputs = z.infer<typeof memberSchema>;

type AddSubscriberProps = {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
};

export default function AddSubscriber({ chatId, isOpen, onClose }: AddSubscriberProps) {
    const { members, addMembers, refreshMembers } = useManagedChats(chatId);
    useEffect(() => {
        if (isOpen) void refreshMembers();
    }, [isOpen, refreshMembers]);

    const {
        handleSubmit,
        register,
        setError,
        formState: { errors, isSubmitting },
        reset,
    } = useForm<memberFormInputs>({
        resolver: zodResolver(memberSchema),
        defaultValues: { members: "" },
    });

    const onSubmit: SubmitHandler<memberFormInputs> = async (data) => {
        const parsed = data.members
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((ref) => memberRefSchema.safeParse(ref));

        const refs: string[] = [];
        for (const result of parsed) {
            if (!result.success) {
                setError("members", { type: "manual", message: "Use a UUID or an @username" });
                return;
            }
            refs.push(result.data);
        }

        const existing = new Set(
            members.flatMap((member) => [
                member.userId.toLowerCase(),
                ...(member.username ? [member.username.toLowerCase()] : []),
            ]),
        );
        const seen = new Set<string>();
        const duplicate = refs.find((ref) => {
            if (existing.has(ref) || seen.has(ref)) return true;
            seen.add(ref);
            return false;
        });

        if (duplicate) {
            setError("members", { type: "manual", message: `${duplicate} is already a member.` });
            return;
        }

        const result = await addMembers(chatId, refs);
        if ("error" in result) {
            setError("members", { type: "manual", message: result.error.message });
            return;
        }
        reset();
        onClose();
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="bg-white dark:bg-gray-900 sm:max-w-[425px]">
                <DialogHeader>
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                        Add new member
                    </h2>
                </DialogHeader>
                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <div>
                        <p className="mb-2 text-gray-600 dark:text-gray-300">
                            Select a user and configure their permissions:
                        </p>
                        <Label htmlFor="members">Members</Label>
                        <Input
                            {...register("members")}
                            id="members"
                            placeholder="@username"
                            data-test="add-member-refs"
                        />
                        {errors.members && (
                            <p className="mt-1 text-sm text-red-500" data-test="add-member-error">
                                {errors.members.message}
                            </p>
                        )}
                    </div>
                    {members.length > 0 && (
                        <div>
                            <p className="mb-2 text-gray-600 dark:text-gray-300">
                                Current members:
                            </p>
                            <ul className="space-y-2">
                                {members.map((member) => (
                                    <li key={member.userId} className="text-gray-800 dark:text-gray-200">
                                        {member.displayName}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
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
                                    Submitting...
                                </>
                            ) : (
                                "Submit"
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
