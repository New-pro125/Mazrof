/* eslint-disable react-hooks/exhaustive-deps */
"use client";
import { CloseIcon } from "@/utils/icons";
import { useEffect, useState } from "react";
import {
    useOpenAlert,
    useFileInfo,
    useFileInput,
    useInputTextMessage,
    useIsMaxSizeError,
} from "@/store/inputMessage";
import { capitalizeFirstLetter } from "@/utils/inputMessage";
import ShowUploadedFiles from "@/components/Chats/InputMessage/ShowUploadedFiles";
import { getFileType } from "@/utils/inputMessage";
import { toast } from "@/shared/ui/use-toast";
import { useChatActions, useChatStore } from "@/features/chat";

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import React from "react";
import { useSettings } from "@/store/settings";
export function UploadingAlert() {
    const { isOpenAlert, setIsOpenAlert } = useOpenAlert();
    const { fileType, setFileType, setUrl, url } = useFileInfo();
    const { caption, setCaption, setUploadedFile, uploadedFile } = useFileInput();
    const { textMessage, setTextMessage } = useInputTextMessage();
    const { setIsMaxSize, isMaxSize } = useIsMaxSizeError();
    const { settings } = useSettings();
    const { sendMediaMessage } = useChatActions();
    const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
    const [isSending, setIsSending] = useState(false);
    const type = getFileType(fileType);
    function handleChangeCaption(event: React.ChangeEvent<HTMLInputElement>) {
        setCaption(event.target.value);
    }
    function unSetVariables() {
        setUrl("");
        setFileType("");
        setUploadedFile(null);
        setIsOpenAlert(false);
        setIsMaxSize(false);
        setCaption("");
        setTextMessage("");
    }
    async function sendFile() {
        if (isSending) return;
        setIsSending(true);
        try {
            if (!selectedChatRoom || !uploadedFile) {
                toast({
                    title: "Upload failed",
                    description: "No file selected.",
                    variant: "destructive",
                });
                return;
            }
            await sendMediaMessage(
                selectedChatRoom.id,
                uploadedFile,
                { caption: caption || undefined },
                url || undefined,
            );
        } finally {
            unSetVariables();
            setIsSending(false);
        }
    }
    useEffect(() => {
        setCaption(textMessage);
    }, [textMessage]);
    return (
        <AlertDialog open={isOpenAlert} onOpenChange={setIsOpenAlert}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle className="flex gap-14 text-center align-middle text-2xl">
                        <AlertDialogCancel
                            onClick={unSetVariables}
                            className={`${!isMaxSize && type === "" ? "hidden" : ""}`}
                        >
                            <CloseIcon />
                        </AlertDialogCancel>
                        Send {capitalizeFirstLetter(type)}
                    </AlertDialogTitle>
                    <AlertDialogDescription className="text-center text-xl">
                        {isMaxSize
                            ? `This File is exceeding the maximum size ${settings?.maxLimitFileSize}`
                            : ""}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <div className={`max-h-96 w-full overflow-hidden ${isMaxSize ? "hidden" : ""}`}>
                    <ShowUploadedFiles />
                </div>
                <AlertDialogFooter className={`${isMaxSize ? "hidden" : ""}`}>
                    <input
                        type="text"
                        className={`w-full bg-white outline-none dark:bg-black ${type === "" ? "hidden" : ""}`}
                        placeholder="Add a caption..."
                        value={caption}
                        onChange={(event) => handleChangeCaption(event)}
                    />
                    <AlertDialogAction
                        className={`bg-blue-700 hover:bg-blue-500 dark:bg-purple-700 dark:hover:bg-purple-500 ${type === "" ? "hidden" : ""}`}
                        disabled={isSending}
                        onClick={() => void sendFile()}
                    >
                        SEND
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
