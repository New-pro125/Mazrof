import { useState } from "react";

import { MuteNotification } from "@/features/groups";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { ThreeDotsIcon } from "@/shared/ui/icons";

type PersonalDropDownMenuProps = {
  chatId: string;
};

export function PersonalDropDownMenu({ chatId }: PersonalDropDownMenuProps) {
  const [isMuteNotificationsOpen, setIsMuteNotificationsOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>
          <ThreeDotsIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="dark:bg-black dark:text-white">
          <DropdownMenuItem>Block</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setIsMuteNotificationsOpen(true)}>
            Mute Notifications
          </DropdownMenuItem>
          <DropdownMenuItem>Forward Message</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="hidden">
        <MuteNotification
          chatId={chatId}
          isOpen={isMuteNotificationsOpen}
          onClose={() => setIsMuteNotificationsOpen(false)}
        />
      </div>
    </>
  );
}
