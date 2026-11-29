"use client";

import Image from "next/image";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import type { ViewerSettings } from "../../domain/settings";

export type AvatarPickerProps = {
  viewer: ViewerSettings;
  onUpload: (file: File) => Promise<void>;
  onClear: () => Promise<void>;
};

export function AvatarPicker({ viewer, onUpload, onClear }: AvatarPickerProps) {
  return (
    <section aria-label="Avatar" className="flex flex-col items-start gap-3">
      <h2 className="font-medium">Profile photo</h2>
      {viewer.avatarUrl ? (
        <Image
          src={viewer.avatarUrl}
          alt="Profile avatar"
          width={96}
          height={96}
          unoptimized
          className="rounded-full object-cover"
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="avatar-upload">Upload avatar</Label>
        <Input
          id="avatar-upload"
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onUpload(file);
          }}
        />
      </div>
      {viewer.avatarKey ? (
        <Button type="button" variant="outline" onClick={() => void onClear()}>
          Remove avatar
        </Button>
      ) : null}
    </section>
  );
}
