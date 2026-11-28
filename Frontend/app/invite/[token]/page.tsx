"use client";

import { useState } from "react";

import { useParams, useRouter } from "next/navigation";

import { useManagedChats } from "@/features/chat";
import { tokenInputSchema } from "@/features/chat/contract/managed-chat.inputs";
import { Button } from "@/shared/ui/button";

export default function InvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { joinByInvite } = useManagedChats();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const onJoin = async () => {
    const parsed = tokenInputSchema.safeParse({ token: params.token });
    if (!parsed.success) {
      setError("Invalid invite link");
      return;
    }
    setPending(true);
    setError(null);
    const result = await joinByInvite(parsed.data.token);
    setPending(false);
    if ("error" in result) setError(result.error.message);
    else router.push("/");
  };

  return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-xl font-semibold">Join chat</h1>
      <Button onClick={onJoin} disabled={pending} data-test="invite-join">
        {pending ? "Joining..." : "Join chat"}
      </Button>
      {error && <p className="text-sm text-red-500" data-test="invite-error">{error}</p>}
    </main>
  );
}
