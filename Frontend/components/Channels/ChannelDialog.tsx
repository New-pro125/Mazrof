import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useManagedChats } from "@/features/chat";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTrigger,
} from "@/shared/ui/dialog";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";

const channelSchema = z.object({
    name: z.string().min(3, { message: "Channel name must be at least 3 characters" }).max(128),
    description: z.string().max(280).optional(),
});

function ChannelDialog() {
    const [isOpen, setIsOpen] = useState<boolean>(false);
    const { createChannel } = useManagedChats();
    const {
        register,
        setError,
        handleSubmit,
        formState: { errors, isSubmitting },
        reset,
    } = useForm({
        resolver: zodResolver(channelSchema),
        defaultValues: {
            name: "",
            description: "",
        },
    });
    const setErrorRoot = (message: string) => {
        setError("root", {
            type: "manual",
            message: message,
        });
    };
    const onSubmit = async (data: z.infer<typeof channelSchema>) => {
        const result = await createChannel({
            title: data.name,
            description: data.description || undefined,
        });
        if ("error" in result) {
            setErrorRoot(result.error.message);
            return;
        }
        reset();
        setIsOpen(false);
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" className="w-full font-medium hover:bg-gray-200">
                    New Channel
                </Button>
            </DialogTrigger>
            <DialogContent className="bg-white dark:bg-gray-900 sm:max-w-[425px]">
                <DialogHeader>
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                        Create a New Channel
                    </h2>
                </DialogHeader>

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="name" className="text-gray-700 dark:text-gray-300">
                            Channel Name
                        </Label>
                        <Input
                            {...register("name")}
                            id="name"
                            placeholder="Enter channel name"
                            className="w-full border-gray-300 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            data-test="channel-name"
                        />
                        {errors.name && (
                            <p className="text-sm text-red-500" data-test="channel-name-error">
                                {errors.name.message}
                            </p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <Label
                            htmlFor="description"
                            className="text-gray-700 dark:text-gray-300"
                        >
                            Description (optional)
                        </Label>
                        <Input
                            {...register("description")}
                            id="description"
                            placeholder="Enter channel description"
                            className="w-full border-gray-300 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            data-test="channel-description"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label className="text-gray-700 dark:text-gray-300">Channel Privacy</Label>
                        <RadioGroup defaultValue="false" className="flex space-x-4">
                            <div className="flex items-center space-x-2">
                                <RadioGroupItem
                                    value="true"
                                    id="public"
                                    className="text-blue-500 dark:text-blue-400"
                                    data-test="channel-privacy-public"
                                />
                                <Label
                                    htmlFor="public"
                                    className="text-gray-700 dark:text-gray-300"
                                >
                                    Public
                                </Label>
                            </div>
                            <div className="flex items-center space-x-2">
                                <RadioGroupItem
                                    value="false"
                                    id="private"
                                    className="text-blue-500 dark:text-blue-400"
                                    data-test="channel-privacy-private"
                                />
                                <Label
                                    htmlFor="private"
                                    className="text-gray-700 dark:text-gray-300"
                                >
                                    Private
                                </Label>
                            </div>
                        </RadioGroup>
                    </div>

                    {errors.root && (
                        <div className="mx-auto mt-4 text-sm text-red-700" data-testid="root-error">
                            {errors.root.message}
                        </div>
                    )}
                    <DialogFooter className="mt-4">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                className="mr-2"
                                data-test="channel-cancelButton"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={isSubmitting}
                            className="bg-blue-500 text-white hover:bg-blue-600 dark:bg-blue-700 dark:hover:bg-blue-800"
                            data-test="channel-createButton"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Creating...
                                </>
                            ) : (
                                "Create Channel"
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default ChannelDialog;
