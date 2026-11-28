import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, SubmitHandler, useForm } from "react-hook-form";
import { z } from "zod";

import { useChatStore, useManagedChats } from "@/features/chat";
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
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";

const settingsSchema = z.object({ visibility: z.enum(["private", "public"]) });

type SettingsInputs = z.infer<typeof settingsSchema>;

type ChannelSettingsProps = {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
};

export default function ChannelSettings({ chatId, isOpen, onClose }: ChannelSettingsProps) {
    const [error, setError] = useState<string | null>(null);
    const { setVisibility } = useManagedChats();
    const visibility = useChatStore.getState().getChat(chatId)?.visibility ?? "private";
    const {
        control,
        handleSubmit,
        reset,
        formState: { errors, isSubmitting },
    } = useForm<SettingsInputs>({
        resolver: zodResolver(settingsSchema),
        defaultValues: { visibility },
    });

    useEffect(() => {
        if (isOpen) reset({ visibility });
    }, [chatId, isOpen, reset, visibility]);

    const onSubmit: SubmitHandler<SettingsInputs> = async (data) => {
        const result = await setVisibility(chatId, data.visibility);
        if ("error" in result) {
            setError(result.error.message);
            return;
        }
        onClose();
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogTrigger asChild>
                <Button className="bg-blue-500 text-white hover:bg-blue-600 dark:bg-blue-700 dark:hover:bg-blue-800">
                    Channel Settings
                </Button>
            </DialogTrigger>
            <DialogContent aria-describedby="channel-settings-description">
                <DialogHeader>
                    <DialogTitle>Channel Settings</DialogTitle>
                    <p id="channel-settings-description" className="text-sm text-gray-500">
                        Manage your channel&apos;s settings.
                    </p>
                </DialogHeader>
                <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                    <div className="space-y-2">
                        <Label className="text-gray-700 dark:text-gray-300">Channel Privacy</Label>
                        <Controller
                            control={control}
                            name="visibility"
                            render={({ field }) => (
                                <RadioGroup
                                    value={field.value}
                                    onValueChange={field.onChange}
                                    className="flex space-x-4"
                                >
                                    <div className="flex items-center space-x-2">
                                        <RadioGroupItem
                                            value="public"
                                            id="public"
                                            data-test="channel-privacy-public"
                                            className="text-blue-500 dark:text-blue-400"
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
                                            value="private"
                                            id="private"
                                            data-test="channel-privacy-private"
                                            className="text-blue-500 dark:text-blue-400"
                                        />
                                        <Label
                                            htmlFor="private"
                                            className="text-gray-700 dark:text-gray-300"
                                        >
                                            Private
                                        </Label>
                                    </div>
                                </RadioGroup>
                            )}
                        />
                        {errors.visibility && (
                            <p className="text-sm text-red-500">{errors.visibility.message}</p>
                        )}
                    </div>

                    {error && <p className="text-sm text-red-500">{error}</p>}

                    <DialogFooter>
                        <DialogClose asChild>
                            <Button type="button" variant="outline" className="mr-2">
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full bg-blue-500 text-white hover:bg-blue-600 dark:bg-blue-700 dark:hover:bg-blue-800"
                        >
                            {isSubmitting ? "Saving..." : "Save Settings"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
