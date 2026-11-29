import { Suspense, useEffect, useRef, useState } from "react";

import { checkClickOutside } from "@/shared/client/click-outside";
import { SmileFaceIcon, StickersIcon, GifIcon } from "@/shared/ui/icons";

import Emoji from "./Emoji";
import StickersGif from "./StickersGifs";

function EmojiStickersGif() {
  const [isShowEmojiStickers, setIsShowEmojiStickers] = useState<boolean>(false);
  const [selectedOption, setselectedOption] = useState<string>("Emoji");

  const emojiRef = useRef<HTMLDivElement | null>(null);
  function handleOnClick(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsShowEmojiStickers(true);
  }
  const handleClickOutside = (event: MouseEvent) => {
    if (checkClickOutside(event, emojiRef.current)) {
      setselectedOption("Emoji");
      setIsShowEmojiStickers(false);
    }
  };

  const handleOnClickOption = (event: React.MouseEvent<HTMLButtonElement>, option: string) => {
    event.preventDefault();
    setselectedOption(option);
  };
  useEffect(() => {
    if (isShowEmojiStickers) {
      document.addEventListener("mousedown", handleClickOutside);
    } else {
      document.removeEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isShowEmojiStickers]);
  return (
    <>
      {isShowEmojiStickers && (
        <div
          ref={emojiRef}
          className="absolute bottom-20 left-[11%] flex h-[480px] w-[355px] flex-col items-center justify-between bg-white dark:bg-black"
        >
          <div className="h-full w-full">
            <Emoji option={selectedOption} />
            <Suspense fallback={<div>Loading...</div>}>
              <StickersGif option={selectedOption} />
            </Suspense>
          </div>
          <div className="mb-3 flex w-full items-center justify-evenly rounded-md bg-white dark:bg-black">
            <button onClick={(event) => handleOnClickOption(event, "Emoji")}>
              <SmileFaceIcon />
            </button>
            <button onClick={(event) => handleOnClickOption(event, "Stickers")}>
              <StickersIcon />
            </button>
            <button onClick={(event) => handleOnClickOption(event, "Gifs")}>
              <GifIcon />
            </button>
          </div>
        </div>
      )}
      <button
        className="relative left-10 z-10 w-7"
        onClick={(event) => handleOnClick(event)}
        data-test="chatList-chatRoom-emojiButton"
      >
        <SmileFaceIcon />
      </button>
    </>
  );
}

export default EmojiStickersGif;
