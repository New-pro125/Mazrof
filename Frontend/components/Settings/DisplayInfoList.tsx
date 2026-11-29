"use client";
import { AtSign, Info, Mail, Phone } from "lucide-react";

import { useSettings } from "@/features/settings";

import DisplayInfo from "./DisplayInfo";

function DisplayInfoList() {
  const email = useSettings((state) => state.viewer.email);
  const phone = useSettings((state) => state.viewer.phone);
  const username = useSettings((state) => state.viewer.username);
  const bio = useSettings((state) => state.viewer.bio);

  return (
    <div className="flex flex-col gap-4 pb-3">
      <DisplayInfo
        prop={{
          infoType: "email",
          infoContent: email,
          icon: <Mail className="settings-icons" />,
          dataTest: "settings-email",
        }}
      />

      <DisplayInfo
        prop={{
          infoType: "phone",
          infoContent: phone ?? undefined,
          icon: <Phone className="settings-icons" />,
          dataTest: "settings-phone",
        }}
      />

      <DisplayInfo
        prop={{
          infoType: "UserName",
          infoContent: username ?? undefined,
          icon: <AtSign className="settings-icons" />,
          dataTest: "settings-username",
        }}
      />

      <DisplayInfo
        prop={{
          infoType: "bio",
          infoContent: bio ?? undefined,
          icon: <Info className="settings-icons" />,
          dataTest: "settings-bio",
        }}
      />
    </div>
  );
}

export default DisplayInfoList;
