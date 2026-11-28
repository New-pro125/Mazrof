"use client";

import { useEffect, useState } from "react";

import { Copy } from "lucide-react";

import { useManagedChats } from "@/features/chat";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

type InviteLinkDialogProps = {
  chatId: string;
  isOpen: boolean;
  onClose: () => void;
};

export default function InviteLinkDialog({ chatId, isOpen, onClose }: InviteLinkDialogProps) {
  const { invite, issueInvite, revokeInvite } = useManagedChats(chatId);
  const [isCopied, setIsCopied] = useState(false);
  const link = invite && "url" in invite ? invite.url : (invite?.tokenHint ?? "");

  useEffect(() => {
    if (isOpen) void issueInvite(chatId);
  }, [chatId, isOpen, issueInvite]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(link);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogTrigger asChild>
        <Button>Show Invite Link</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite Link</DialogTitle>
          <DialogDescription>Share this link to invite others to join the chat</DialogDescription>
        </DialogHeader>
        <p>{link}</p>
        <Button onClick={handleCopy}>
          <Copy size={18} />
          {isCopied ? "Copied!" : "Copy to Clipboard"}
        </Button>
        <Button
          onClick={() => {
            void revokeInvite(chatId).then((result) => {
              if (result.ok) onClose();
            });
          }}
        >
          Revoke Link
        </Button>
      </DialogContent>
    </Dialog>
  );
}
