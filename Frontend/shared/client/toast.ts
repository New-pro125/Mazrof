import type * as React from "react";

export type ToastActionElement = React.ReactElement;

export type ToastProps = {
    variant?: "default" | "destructive";
    title?: React.ReactNode;
    description?: React.ReactNode;
    action?: ToastActionElement;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    duration?: number;
};
