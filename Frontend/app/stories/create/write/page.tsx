"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { sendStory } from "@/services/Stories/Stories";

export default function CreateStoryWithText() {
  const [text, setText] = useState<string>("");
  const [color, setColor] = useState<string>("blue");
  const [backgroundMedia, setBackgroundMedia] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | null>("image");
  const router = useRouter();

  const colors = ["blue", "green", "yellow", "red", "purple", "black"];

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value);

  const handleColorChange = (clr: string) => {
    if (!backgroundMedia) setColor(clr);
  };

  const handleMediaUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const fileType = file.type.startsWith("image") ? "image" : "video";
      const reader = new FileReader();

      reader.onloadend = () => {
        const base64Media = reader.result as string;
        setBackgroundMedia(base64Media);
        setMediaType(fileType);
        setColor(""); // Reset color when media is selected
      };

      reader.readAsDataURL(file);
    }
  };

  const handleDeselectMedia = () => {
    setBackgroundMedia(null);
    setMediaType("image");
    setColor("blue");
  };

  const handleSubmit = async () => {
    const story = {
      content: text || "",
      mediaType: backgroundMedia ? (mediaType === "image" ? "photo" : "video") : "photo",
      color: backgroundMedia ? "blue" : color,
      storyMedia: backgroundMedia || undefined,
    };

    try {
      await sendStory(story);
      router.push("/stories");
    } catch (error) {
      console.error("Error submitting story:", error);
      alert("Failed to submit the story. Please try again.");
    }
  };

  return (
    <div
      className="flex h-screen w-screen flex-col items-center justify-center"
      style={{
        backgroundColor: backgroundMedia ? "transparent" : color,
        backgroundImage: mediaType === "image" ? `url(${backgroundMedia})` : "none",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      <div className="w-full max-w-lg rounded-lg bg-white bg-opacity-60 p-6 shadow-lg">
        <textarea
          data-test="story-text"
          value={text}
          onChange={handleTextChange}
          placeholder="Write your story here..."
          className="mb-6 w-full rounded-lg border-2 border-white bg-transparent p-4 text-center text-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-400"
        />
        <div className="mb-6 flex justify-center gap-4">
          {colors.map((clr) => (
            <button
              key={clr}
              data-test="story-color"
              data-color={clr}
              onClick={() => handleColorChange(clr)}
              style={{ backgroundColor: clr }}
              className="h-12 w-12 transform rounded-full hover:scale-105"
            />
          ))}
        </div>
        <div className="mb-6 text-center">
          <input
            type="file"
            accept="image/*,video/*"
            onChange={handleMediaUpload}
            className="cursor-pointer rounded-lg bg-blue-500 px-4 py-2 text-white hover:bg-blue-600"
          />
        </div>
        {backgroundMedia && (
          <div className="mb-6 text-center">
            <button
              onClick={handleDeselectMedia}
              className="rounded-lg bg-red-500 p-2 text-white hover:bg-red-600"
            >
              Deselect Media
            </button>
          </div>
        )}
        <div className="text-center">
          <button
            data-test="story-submit"
            onClick={handleSubmit}
            className="rounded-lg bg-gradient-to-r from-pink-500 via-red-500 to-yellow-500 p-4 text-white shadow-xl hover:scale-105 hover:shadow-2xl"
          >
            Submit Story
          </button>
        </div>
      </div>
    </div>
  );
}
