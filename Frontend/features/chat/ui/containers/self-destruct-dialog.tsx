"use client";

import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import { toast } from "@/shared/ui/use-toast";

import { useChatStore } from "../../client/chat-store";
import { useManagedChats } from "../../client/managed-chats";
import type { SelfDestructPreset } from "../../domain/chat";

type Selection = SelfDestructPreset | "off";

const options: { label: string; value: Selection }[] = [
  { label: "Off", value: "off" },
  { label: "24 hours", value: "24h" },
  { label: "7 days", value: "7d" },
  { label: "90 days", value: "90d" },
];

type SelfDestructDialogProps = {
  chatId: string;
  isOpen: boolean;
  onClose: () => void;
};

export function SelfDestructDialog({ chatId, isOpen, onClose }: SelfDestructDialogProps) {
  const [loading, setLoading] = useState(false);
  const { setSelfDestruct } = useManagedChats(chatId);
  const currentPreset = useChatStore(
    (state) => state.chats.find((chat) => chat.id === chatId)?.selfDestructPreset ?? null,
  );
  const [selected, setSelected] = useState<Selection>(currentPreset ?? "off");

  useEffect(() => {
    if (isOpen) setSelected(currentPreset ?? "off");
  }, [isOpen, currentPreset]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    try {
      const preset = selected === "off" ? null : selected;
      const result = await setSelfDestruct(chatId, preset);
      if ("error" in result) {
        toast({
          title: "Self-destruct update failed",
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
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Self-destruct timer</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit}>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Applies to messages you send after saving. Existing messages are unchanged.
            </p>
            <RadioGroup
              value={selected}
              onValueChange={(value) => setSelected(value as Selection)}
              className="space-y-2"
            >
              {options.map((option) => (
                <div key={option.value} className="flex items-center space-x-2">
                  <RadioGroupItem value={option.value} id={`self-destruct-${option.value}`} />
                  <Label
                    htmlFor={`self-destruct-${option.value}`}
                    className="flex cursor-pointer items-center space-x-2"
                  >
                    {option.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
