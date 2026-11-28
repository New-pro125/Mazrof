"use client";
import { useShowFileOptions } from "@/store/inputMessage";
import { AttachFileIcon } from "@/utils/icons";

import UploadFilesOption from "./UploadFileOptions";

function AttachFiles() {
    const { isShow, setIsShow } = useShowFileOptions();
    function handleOnClick(event: React.MouseEvent<HTMLButtonElement>) {
        event.preventDefault();
        setIsShow();
    }
    return (
        <>
            {isShow && <UploadFilesOption />}
            <button
                className="relative  right-10 z-10 w-7"
                onClick={(event) => handleOnClick(event)}
                data-test="chatList-chatRoom-attachFile"
            >
                <AttachFileIcon />
            </button>
        </>
    );
}

export default AttachFiles;
