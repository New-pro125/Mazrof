"use client";

import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";

import type { PrivacySettings } from "../../domain/settings";

type VisibilityKey = keyof Pick<
  PrivacySettings,
  "profilePhotoVisibility" | "lastSeenVisibility" | "storiesVisibility"
>;

export type PrivacyOptionsProps = {
  privacy: PrivacySettings;
  onUpdate: (input: Partial<PrivacySettings>) => void;
  status?: "saving" | "saved" | "error";
};

const groups: { key: VisibilityKey; label: string }[] = [
  { key: "profilePhotoVisibility", label: "Profile photo" },
  { key: "lastSeenVisibility", label: "Last seen" },
  { key: "storiesVisibility", label: "Stories" },
];

const statusText: Record<NonNullable<PrivacyOptionsProps["status"]>, string> = {
  saving: "Saving...",
  saved: "Saved.",
  error: "Could not save.",
};

export function PrivacyOptions({ privacy, onUpdate, status }: PrivacyOptionsProps) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-medium">Privacy</h2>
      {groups.map(({ key, label }) => (
        <div key={key} className="flex flex-col gap-2">
          <p className="text-sm">{label}</p>
          <RadioGroup
            value={privacy[key]}
            onValueChange={(value) => {
              if (value === "everyone" || value === "nobody") onUpdate({ [key]: value });
            }}
            className="flex gap-8"
          >
            <div className="flex items-center gap-2">
              <RadioGroupItem value="everyone" id={`${key}-everyone`} />
              <Label htmlFor={`${key}-everyone`} className="text-base">
                Everyone
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="nobody" id={`${key}-nobody`} />
              <Label htmlFor={`${key}-nobody`} className="text-base">
                Nobody
              </Label>
            </div>
          </RadioGroup>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <Checkbox
          id="read-receipts"
          checked={privacy.readReceiptsEnabled}
          onCheckedChange={(checked) => onUpdate({ readReceiptsEnabled: checked === true })}
        />
        <Label htmlFor="read-receipts" className="text-base">
          Read receipts
        </Label>
      </div>
      {status ? (
        <p
          role="status"
          className={`text-sm ${status === "error" ? "text-red-900" : "text-blue-700"}`}
        >
          {statusText[status]}
        </p>
      ) : null}
    </section>
  );
}
