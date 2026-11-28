/* eslint-disable react-hooks/exhaustive-deps */
"use client";
import { useEffect } from "react";

import Image from "next/image";

import { Stickers, Gifs } from "@/data";
import { toast } from "@/shared/ui/use-toast";
import { useStickersGifs } from "@/store/inputMessage";
import { StickerGif } from "@/types/inputMessage";

function StickersGifs({ option }: { option: string }) {
    function onSendStickers() {
        toast({ title: "Unavailable", description: "Stickers and GIFs are not available yet." });
    }
    const { stickers, gifs, setGifs, setStickers } = useStickersGifs();
    const fetchStickers = async () => {
        setStickers(Stickers as StickerGif[]);
    };
    const fetchGifs = () => {
        setGifs(Gifs as StickerGif[]);
    };
    useEffect(() => {
        if (option === "Stickers" && stickers.length === 0) {
            fetchStickers();
        }
        if (option === "Gifs" && gifs.length === 0) {
            fetchGifs();
        }
    }, [option]);

    const data = option === "Stickers" ? stickers : gifs;
    return (
        <>
            {option !== "Emoji" && (
                <div
                    className="grid h-[440px] w-full grid-cols-3 items-center justify-items-center gap-2 overflow-y-auto p-2"
                    data-testid={option}
                >
                    {data?.map((item) => (
                        <div
                            key={item.id}
                            className="my-1 h-[100px] w-[100px] items-center justify-center"
                        >
                            <Image
                                src={item.url}
                                width={100}
                                height={100}
                                alt={option}
                                data-testid={option + item.id}
                                onClick={() => onSendStickers()}
                            />
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}

export default StickersGifs;
