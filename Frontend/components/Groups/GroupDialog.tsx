import React, { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { useManagedChats } from "@/features/chat";
import { Button } from "@/shared/ui/button";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";

const groupSchema = z.object({
    name: z.string().min(3, { message: "Group name must be at least 3 characters" }).max(128),
    members: z
        .string()
        .trim()
        .transform((value) => value.replace(/^@/, "").toLowerCase())
        .refine(
            (value) => value.length === 0 || /^[a-z][a-z0-9_]{4,31}$/.test(value),
            "Use an @username",
        ),
});

function GroupDialog() {
    const [isOpen, setIsOpen] = useState<boolean>(false);
    const { createGroup } = useManagedChats();

    const {
        register,
        setError,
        handleSubmit,
        formState: { errors, isSubmitting },
        reset,
    } = useForm({
        resolver: zodResolver(groupSchema),
        defaultValues: {
            name: "",
            members: "",
        },
    });

    const setRootError = (message: string) => {
        setError("root", {
            type: "manual",
            message,
        });
    };

    const onSubmit = async (data: z.infer<typeof groupSchema>) => {
        const result = await createGroup({
            title: data.name,
            members: data.members ? [data.members] : [],
        });
        if ("error" in result) {
            setRootError(result.error.message);
            return;
        }
        reset();
        setIsOpen(false);
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" className="w-full font-medium hover:bg-gray-200">
                    New Group
                </Button>
            </DialogTrigger>
            <DialogContent className="bg-white dark:bg-gray-900 sm:max-w-[425px]">
                <DialogHeader>
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                        Create a New Group
                    </h2>
                </DialogHeader>

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="name">Group Name</Label>
                        <Input
                            {...register("name")}
                            id="name"
                            placeholder="Enter group name"
                            data-test="group-name"
                        />
                        {errors.name && (
                            <p className="text-sm text-red-500" data-test="group-name-error">
                                {errors.name.message}
                            </p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="members">Members (optional)</Label>
                        <Input
                            {...register("members")}
                            id="members"
                            placeholder="@username"
                            data-test="group-members"
                        />
                    </div>

                    {/* // Visibility is set after creation in GroupSettings; backend create has no visibility field. */}
                    <div className="space-y-2">
                        <Label>Group Privacy</Label>
                        <RadioGroup defaultValue="false" className="flex space-x-4">
                            <div>
                                <RadioGroupItem
                                    value="true"
                                    id="public"
                                    data-test="group-privacy-public"
                                />
                                <Label htmlFor="public">Public</Label>
                            </div>
                            <div>
                                <RadioGroupItem
                                    value="false"
                                    id="private"
                                    data-test="group-privacy-private"
                                />
                                <Label htmlFor="private">Private</Label>
                            </div>
                        </RadioGroup>
                    </div>

                    {errors.root && (
                        <div className="text-sm text-red-700" data-testid="root-error">
                            {errors.root.message}
                        </div>
                    )}

                    <DialogFooter>
                        <DialogClose asChild>
                            <Button type="button" variant="outline" data-test="group-cancelButton">
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={isSubmitting}
                            data-test="group-createButton"
                        >
                            {isSubmitting ? "Creating..." : "Create Group"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default GroupDialog;
