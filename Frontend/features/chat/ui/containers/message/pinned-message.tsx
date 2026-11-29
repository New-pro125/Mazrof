import Image from "next/image";

import { useMessageContext } from "@/features/chat/client/message-provider";

export function PinnedMessage() {
  const message = useMessageContext();
  return (
    <div>
      {message?.imageUrl && <Image src={message?.imageUrl[0]} alt="photo" />}
      <p>{message?.text?.slice(0, 30)}...</p>
    </div>
  );
}
