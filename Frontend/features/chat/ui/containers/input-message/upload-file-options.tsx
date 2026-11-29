/* eslint-disable react-hooks/exhaustive-deps */
"use client";
import { useEffect, useRef } from "react";

import { canUpload, useSettings } from "@/features/settings";
import { checkClickOutside } from "@/shared/client/click-outside";
import { UploadImageIcon, UploadFileIcon, CompressIcon } from "@/shared/ui/icons";

import { compressMedia, convertFileToImageVideo } from "../../../client/input-message-media";
import {
  useFileInfo,
  useFileInput,
  useIsMaxSizeError,
  useOpenAlert,
  useShowFileOptions,
} from "../../../client/input-message-store";

export function UploadFilesOption() {
  const optionRef = useRef<HTMLDivElement | null>(null);
  const maxLimitFileSize = useSettings((state) => state.storage.maxLimitFileSize);
  const { isShow, setIsShow } = useShowFileOptions();
  const { setUploadedFile } = useFileInput();
  const { setUrl, setFileType } = useFileInfo();
  const { setIsOpenAlert } = useOpenAlert();
  const { setIsMaxSize } = useIsMaxSizeError();
  const handleClickOutside = (event: MouseEvent) => {
    if (checkClickOutside(event, optionRef.current)) {
      setIsShow();
    }
  };
  const handleOnChooseCompress = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      setIsOpenAlert(true);
      const compress: File | undefined = await compressMedia(event.target.files[0]);
      filesChecks(compress); //if he close the alert before loading has been completed
    }
  };
  const filesChecks = (file: File | undefined) => {
    if (file && canUpload(file.size, maxLimitFileSize)) {
      convertFileToImageVideo(file, setFileType, setUrl, setIsOpenAlert);
      setUploadedFile(file);
    } else {
      setIsMaxSize(true);
      setIsOpenAlert(true);
    }
  };
  const handleOnChooseFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      const file: File = event.target.files[0];
      filesChecks(file);
    }
  };
  useEffect(() => {
    if (isShow) {
      document.addEventListener("mousedown", handleClickOutside);
    } else {
      document.removeEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isShow]);
  return (
    <div
      className="absolute bottom-16 right-[8%] flex w-52 flex-col items-start rounded-md bg-gray-200 align-bottom dark:bg-gray-600"
      ref={optionRef}
    >
      <div className="file-option-container">
        <label htmlFor="compress-media-upload" className="file-option-label">
          <CompressIcon />
          <p>Compress Media</p>
        </label>
        <input
          id="compress-media-upload"
          type="file"
          className="hidden"
          accept="image/jpeg, image/png, image/gif, image/webp,video/*"
          onChange={(event) => handleOnChooseCompress(event)}
          data-testid="Compress Media"
        />
      </div>
      <div className="file-option-container">
        <label htmlFor="photo-upload" className="file-option-label">
          <UploadImageIcon />
          <p>Photo or Video</p>
        </label>
        <input
          id="photo-upload"
          type="file"
          className="hidden"
          accept="image/*,video/*"
          onChange={(event) => handleOnChooseFile(event)}
          data-testid="Photo or Video"
        />
      </div>
      <div className="file-option-container">
        <label htmlFor="file-upload" className="file-option-label">
          <UploadFileIcon />
          <p>Document</p>
        </label>
        <input
          id="file-upload"
          type="file"
          className="hidden"
          onChange={(event) => handleOnChooseFile(event)}
          data-testid="Document"
        />
      </div>
    </div>
  );
}
