"use client";
import { MouseEvent } from "react";

import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuTrigger,
} from "@/shared/ui/context-menu";

import DeleteMessage from "./DeleteMessage";
import EditMessage from "./EditMessage";
import ForwardMessage from "./ForwardMessage";

export function MessageDialog() {
    const handleContextMenuItemClick = (e: MouseEvent) => {
        // Prevent event propagation to parent elements
        e.stopPropagation();
    };

    return (
        <ContextMenu>
            <ContextMenuTrigger className="flex h-full w-full cursor-default items-center" />
            <ContextMenuContent>
                <ContextMenuItem inset onClick={handleContextMenuItemClick}>
                    <EditMessage />
                </ContextMenuItem>
                <ContextMenuItem inset onClick={handleContextMenuItemClick}>
                    <DeleteMessage />
                </ContextMenuItem>
                <ContextMenuItem inset onClick={handleContextMenuItemClick}>
                    <ForwardMessage />
                </ContextMenuItem>
                <ContextMenuItem inset onClick={handleContextMenuItemClick}>
                    Pin
                </ContextMenuItem>
                <ContextMenuItem inset onClick={handleContextMenuItemClick}>
                    Reply
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    );
}
