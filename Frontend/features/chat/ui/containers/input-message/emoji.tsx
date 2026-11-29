"use client";
import { EmojiPicker, emojiData } from "../../../client/browser-ui";
import { useInputTextMessage } from "../../../client/input-message-store";

export function Emoji({ option }: { option: string }) {
  const { setEmoji } = useInputTextMessage();

  const onEmojiClick = (emojiObject: { native: string }) => {
    setEmoji(emojiObject.native);
  };
  return (
    <>
      {option === "Emoji" && (
        <div className="mt-2 w-full">
          <EmojiPicker data={emojiData} onEmojiSelect={onEmojiClick} theme="light" />
        </div>
      )}
    </>
  );
}
