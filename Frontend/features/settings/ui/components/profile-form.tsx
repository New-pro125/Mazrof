"use client";

import type { FormEvent } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { SubmitStatus, type SubmitStatusValue } from "./submit-status";

export type ProfileFormProps = {
  displayName: string;
  username: string;
  bio: string;
  phone: string;
  onSave: (input: {
    displayName: string;
    username: string | null;
    bio: string | null;
    phone: string | null;
  }) => void;
  status?: SubmitStatusValue;
};

export function ProfileForm({
  displayName,
  username,
  bio,
  phone,
  onSave,
  status,
}: ProfileFormProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.checkValidity()) {
      form.reportValidity?.();
      return;
    }

    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    onSave({
      displayName: value("displayName"),
      username: value("username") || null,
      bio: value("bio") || null,
      phone: value("phone") || null,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-displayName">Screen name</Label>
        <Input
          id="profile-displayName"
          name="displayName"
          type="text"
          defaultValue={displayName}
          required
          maxLength={100}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-username">Username</Label>
        <Input
          id="profile-username"
          name="username"
          type="text"
          defaultValue={username}
          pattern="([a-z][a-z0-9_]{4,31})?"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-bio">Bio</Label>
        <Input id="profile-bio" name="bio" type="text" defaultValue={bio} maxLength={70} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-phone">Phone</Label>
        <Input
          id="profile-phone"
          name="phone"
          type="tel"
          defaultValue={phone}
          pattern="(\+[1-9][0-9]{7,14})?"
        />
      </div>
      <div className="flex flex-col items-start gap-2">
        <Button type="submit" disabled={status === "saving"}>
          Save
        </Button>
        {status ? <SubmitStatus status={status} /> : null}
      </div>
    </form>
  );
}
