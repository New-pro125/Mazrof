"use client";

import { useRouter } from "next/navigation";

import { useCreateStory } from "../../client/use-create-story";
import { CreateStoryForm } from "../components/create-story-form";

/** Client boundary for the unified text/image/video create flow. */
export function CreateStoryPage() {
  const router = useRouter();
  const { caption, setCaption, file, selectFile, status, error, submit } = useCreateStory();

  async function handleSubmit() {
    if (await submit()) router.push("/stories");
  }

  return (
    <CreateStoryForm
      caption={caption}
      fileName={file?.name ?? null}
      status={status}
      error={error}
      onCaptionChange={setCaption}
      onFileChange={selectFile}
      onSubmit={() => {
        void handleSubmit();
      }}
    />
  );
}
