import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { useManagedChats } from "@/features/chat";
import { Button } from "@/shared/ui/button";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import { toast } from "@/shared/ui/use-toast";

const muteSchema = z.object({
    muteDuration: z.enum(["8h", "7d", "forever", "unmute"], {
        errorMap: () => ({ message: "Please select a valid mute option" }),
    }),
});

type MuteFormValues = z.infer<typeof muteSchema>;

const muteOptions = [
    { label: "Mute for 8 hours", value: "8h" },
    { label: "Mute for 7 days", value: "7d" },
    { label: "Mute forever", value: "forever" },
    { label: "Unmute", value: "unmute" },
];

type MuteNotificationProps = {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
};

export default function MuteNotification({ chatId, isOpen, onClose }: MuteNotificationProps) {
    const [loading, setLoading] = useState(false);
    const { setMute } = useManagedChats();
    const {
        control,
        handleSubmit,
        formState: { errors },
    } = useForm<MuteFormValues>({
        resolver: zodResolver(muteSchema),
        defaultValues: { muteDuration: "forever" },
    });

    const onSubmit = async ({ muteDuration }: MuteFormValues) => {
        setLoading(true);
        try {
            const preset = muteDuration === "unmute" ? null : muteDuration;
            const result = await setMute(chatId, preset);
            if ("error" in result) {
                toast({
                    title: "Mute failed",
                    description: result.error.message,
                    variant: "destructive",
                });
            }
        } finally {
            setLoading(false);
            onClose();
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogTrigger>Mute Notifications</DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Notifications</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit(onSubmit)}>
                    <div className="space-y-4">
                        <Controller
                            name="muteDuration"
                            control={control}
                            render={({ field }) => (
                                <RadioGroup
                                    value={field.value}
                                    onValueChange={field.onChange}
                                    className="space-y-2"
                                >
                                    {muteOptions.map((option) => (
                                        <div
                                            key={option.value}
                                            className="flex items-center space-x-2"
                                        >
                                            <RadioGroupItem
                                                value={option.value}
                                                id={`mute-${option.value}`}
                                            />
                                            <Label
                                                htmlFor={`mute-${option.value}`}
                                                className="flex cursor-pointer items-center space-x-2"
                                            >
                                                {option.label}
                                            </Label>
                                        </div>
                                    ))}
                                </RadioGroup>
                            )}
                        />
                        {errors.muteDuration && (
                            <p className="text-sm text-red-500">{errors.muteDuration.message}</p>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => onClose()}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={loading} className="bg-blue-600">
                            {loading ? "Saving..." : "Mute"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
