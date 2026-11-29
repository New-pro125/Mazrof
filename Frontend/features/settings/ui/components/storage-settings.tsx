"use client";

import type { FormEvent } from "react";

import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";

import type { StoragePreferences } from "../../domain/settings";

export type StorageSettingsProps = {
  storage: StoragePreferences;
  onSave: (input: Partial<StoragePreferences>) => void;
  status?: "saving" | "saved" | "error";
};

const statusText: Record<NonNullable<StorageSettingsProps["status"]>, string> = {
  saving: "Saving...",
  saved: "Saved.",
  error: "Could not save.",
};

export function StorageSettings({ storage, onSave, status }: StorageSettingsProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const changes: Partial<StoragePreferences> = {};
    const download = Number(data.get("autoDownloadSizeLimit"));
    const upload = Number(data.get("maxLimitFileSize"));

    if (download !== storage.autoDownloadSizeLimit) changes.autoDownloadSizeLimit = download;
    if (upload !== storage.maxLimitFileSize) changes.maxLimitFileSize = upload;
    if (Object.keys(changes).length > 0) onSave(changes);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <h2 className="font-medium">Automatic media download</h2>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between">
          <Label htmlFor="auto-download-size-limit">Max Media Size Auto Download</Label>
          <span>{storage.autoDownloadSizeLimit} MB</span>
        </div>
        <input
          id="auto-download-size-limit"
          name="autoDownloadSizeLimit"
          type="range"
          min={1}
          max={500}
          step={1}
          defaultValue={storage.autoDownloadSizeLimit}
          className="w-full"
        />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between">
          <Label htmlFor="max-limit-file-size">Max Media Size Upload</Label>
          <span>{storage.maxLimitFileSize} MB</span>
        </div>
        <input
          id="max-limit-file-size"
          name="maxLimitFileSize"
          type="range"
          min={1}
          max={500}
          step={1}
          defaultValue={storage.maxLimitFileSize}
          className="w-full"
        />
      </div>
      <div className="flex flex-col items-start gap-2">
        <Button type="submit" disabled={status === "saving"}>
          Save
        </Button>
        {status ? (
          <p
            role="status"
            className={`text-sm ${status === "error" ? "text-red-900" : "text-blue-700"}`}
          >
            {statusText[status]}
          </p>
        ) : null}
      </div>
    </form>
  );
}
