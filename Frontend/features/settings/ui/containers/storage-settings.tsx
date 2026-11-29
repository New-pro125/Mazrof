"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";

import { canUpload } from "../../client/upload-gate";
import type { StoragePreferences } from "../../domain/settings";
import { SubmitStatus, type SubmitStatusValue } from "../components/submit-status";

export type StorageSettingsProps = {
  storage: StoragePreferences;
  onSave: (input: Partial<StoragePreferences>) => void;
  status?: SubmitStatusValue;
};

export function StorageSettings({ storage, onSave, status }: StorageSettingsProps) {
  const [downloadLimit, setDownloadLimit] = useState(storage.autoDownloadSizeLimit);
  const [uploadLimit, setUploadLimit] = useState(storage.maxLimitFileSize);

  useEffect(() => {
    setDownloadLimit(storage.autoDownloadSizeLimit);
    setUploadLimit(storage.maxLimitFileSize);
  }, [storage.autoDownloadSizeLimit, storage.maxLimitFileSize]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canUpload(0, uploadLimit)) return;

    const changes: Partial<StoragePreferences> = {};
    if (downloadLimit !== storage.autoDownloadSizeLimit) {
      changes.autoDownloadSizeLimit = downloadLimit;
    }
    if (uploadLimit !== storage.maxLimitFileSize) changes.maxLimitFileSize = uploadLimit;
    onSave(changes);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <h2 className="font-medium">Automatic media download</h2>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between">
          <Label htmlFor="auto-download-size-limit">Max Media Size Auto Download</Label>
          <span>{downloadLimit} MB</span>
        </div>
        <input
          id="auto-download-size-limit"
          name="autoDownloadSizeLimit"
          type="range"
          min={1}
          max={500}
          step={1}
          value={downloadLimit}
          onChange={(event) => setDownloadLimit(Number(event.target.value))}
          className="w-full"
        />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between">
          <Label htmlFor="max-limit-file-size">Max Media Size Upload</Label>
          <span>{uploadLimit} MB</span>
        </div>
        <input
          id="max-limit-file-size"
          name="maxLimitFileSize"
          type="range"
          min={1}
          max={500}
          step={1}
          value={uploadLimit}
          onChange={(event) => setUploadLimit(Number(event.target.value))}
          className="w-full"
        />
      </div>
      <div className="flex flex-col items-start gap-2">
        <Button type="submit" disabled={status === "saving"}>
          Save
        </Button>
        <SubmitStatus status={status ?? "idle"} />
      </div>
    </form>
  );
}
