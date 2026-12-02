"use client";

import { useState } from "react";

import { Loader2, Pin } from "lucide-react";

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

import { useChatActions } from "../../../client/hooks";
import { useMessageContext } from "../../../client/message-provider";

const PIN_DURATION_SECONDS = 7 * 24 * 60 * 60;

function isActivePin(pinnedAt: string | null | undefined, pinExpiresAt: string | null | undefined) {
  if (!pinnedAt || !pinExpiresAt) return false;
  return Date.parse(pinExpiresAt) > Date.now();
}

export function PinMessage() {
  const { id, chatId, pinnedAt, pinExpiresAt } = useMessageContext();
  const { pinMessage, unpinMessage } = useChatActions();
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pinned = isActivePin(pinnedAt, pinExpiresAt);

  const handleSubmit = async () => {
    setIsSaving(true);
    setError(null);
    try {
      if (pinned) {
        const result = await unpinMessage(chatId, id);
        if (result.ok) {
          setIsOpen(false);
          return;
        }
        setError((result as { error: { message: string } }).error.message);
        return;
      }
      const result = await pinMessage(chatId, id, PIN_DURATION_SECONDS);
      if (result.ok) {
        setIsOpen(false);
        return;
      }
      setError((result as { error: { message: string } }).error.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" className="w-full justify-start font-medium hover:bg-gray-200">
          <Pin className="mr-2 h-4 w-4" aria-hidden="true" />
          {pinned ? "Unpin" : "Pin"}
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-white dark:bg-gray-900 sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-gray-900 dark:text-white">
            {pinned ? "Unpin message" : "Pin message"}
          </DialogTitle>
        </DialogHeader>
        <p className="text-gray-700 dark:text-gray-300">
          {pinned ? "Remove this pinned message?" : "Pin this message for 7 days?"}
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}
        <DialogFooter className="mt-4">
          <DialogClose asChild>
            <Button type="button" variant="outline" className="mr-2" disabled={isSaving}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={isSaving}
            className="bg-blue-500 text-white hover:bg-blue-600 dark:bg-blue-700 dark:hover:bg-blue-800"
            data-testid="pin-confirm"
          >
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                Saving...
              </>
            ) : pinned ? (
              "Unpin"
            ) : (
              "Pin for 7 days"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
