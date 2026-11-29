export type PrivacyOptionsEnum = "everyone" | "contacts" | "nobody";
export type PageNameEnum =
  | "Personal Settings"
  | "Block"
  | "Profile Update"
  | "Devices"
  | "Privacy Settings"
  | "Privacy"
  | "Storage"
  | null;
export type SettingsPageName = {
  settingPageName: PageNameEnum;
  setPageName: (pageName: PageNameEnum) => void;
};
export type PrivacyTitleEnum = "Last Seen" | "Profile Photo" | "Stories" | "Read Receipts";
export type WhoCanAttributeObject = {
  privacyName: string;
  title: PrivacyTitleEnum;
  value: PrivacyOptionsEnum;
};
export type WhoCanAttributes = {
  attribute: WhoCanAttributeObject;
  setWhoCanAttributes: (newValues: WhoCanAttributeObject) => void;
};
