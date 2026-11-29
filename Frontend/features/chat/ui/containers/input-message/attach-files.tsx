"use client";
import { AttachFileIcon } from "@/shared/ui/icons";

import { useShowFileOptions } from "../../../client/input-message-store";

import { UploadFilesOption } from "./upload-file-options";

export function AttachFiles() {
  const { isShow, setIsShow } = useShowFileOptions();
  function handleOnClick(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsShow();
  }
  return (
    <>
      {isShow && <UploadFilesOption />}
      <button
        className="relative right-10 z-10 w-7"
        onClick={(event) => handleOnClick(event)}
        data-test="chatList-chatRoom-attachFile"
      >
        <AttachFileIcon />
      </button>
    </>
  );
}
