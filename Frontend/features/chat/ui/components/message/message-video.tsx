"use client";
import { useState } from "react";
import type { ComponentType } from "react";

import { MoveLeftIcon, MoveRightIcon } from "lucide-react";
import Image from "next/image";

import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent } from "@/shared/ui/dialog";

type VideoSource =
  string | string[] | { media?: string; src: string; type?: string }[] | MediaStream;

type VideoPlayerProps = {
  url?: VideoSource | undefined;
  controls?: boolean | undefined;
  width?: string | number | undefined;
  height?: string | number | undefined;
  "aria-label"?: string | undefined;
};

type MessageVideoProps = {
  videoUrl?: string[] | undefined;
  VideoPlayer?: ComponentType<VideoPlayerProps> | undefined;
};

export function MessageVideo({ videoUrl, VideoPlayer }: MessageVideoProps) {
  const [selectedVideo, setSelectedVideo] = useState<number>(-1);
  const [isOpen, setIsOpen] = useState<boolean>(false);

  const handleVideoClick = (index: number) => {
    setSelectedVideo(index);
    setIsOpen(true);
  };

  let videos = videoUrl;
  videos = videos || [];

  return (
    <div className="flex w-full flex-wrap">
      {videos.slice(0, 4).map((video, index) => (
        <figure
          key={index}
          className={`relative ${videos.length === 1 ? "w-full" : "w-1/2"}`}
          onClick={() => handleVideoClick(index)}
        >
          <Image
            src={
              "https://png.pngtree.com/png-vector/20190215/ourmid/pngtree-play-video-icon-graphic-design-template-vector-png-image_530837.jpg"
            }
            width={200}
            height={200}
            alt={`video ${index + 1}`}
            className="cursor-pointer rounded-md object-cover"
          />
          {index === 3 && videos.length > 4 && (
            <div className="absolute inset-0 flex items-center justify-center rounded-md bg-black bg-opacity-50 text-lg font-bold text-white">
              +{videos.length - 4}
            </div>
          )}
        </figure>
      ))}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          className="flex h-[90vh] items-center justify-center border-none bg-transparent p-8 text-white"
          onClick={(e) => e.stopPropagation()} // Prevent dialog close on content click
        >
          <div className="flex items-center justify-center space-x-6">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (selectedVideo > 0) setSelectedVideo(selectedVideo - 1);
              }}
              disabled={selectedVideo === 0}
              aria-label="Previous Video"
            >
              <MoveLeftIcon />
            </Button>
            <div className="h-full w-full">
              {selectedVideo >= 0 && VideoPlayer && (
                <VideoPlayer
                  url={videos[selectedVideo]}
                  controls
                  width={"60vw"}
                  height={`${window.innerWidth < 768 ? "40vh" : "60vh"}`}
                  aria-label={`video ${selectedVideo + 1}`}
                />
              )}
            </div>
            <Button
              aria-label="Next Video"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (selectedVideo < videos.length - 1) {
                  setSelectedVideo(selectedVideo + 1);
                }
              }}
              disabled={selectedVideo === videos.length - 1}
            >
              <MoveRightIcon />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
