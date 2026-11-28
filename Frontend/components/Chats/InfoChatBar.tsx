"use client";

import { useState, ReactNode } from "react";

import Image from "next/image";

import { useChatStore } from "@/features/chat";
import { LeftArrowIcon, VoiceCallIcon, VideoCallIcon } from "@/utils/icons";

import PersonalDropDownMenu from "../PersonalChats/PersonalDropDownMenu";
import Avatar from "../SideBar/Avatar";
import Voicecall from "../Voicecalls/Voicecall";

type InfoChatBarSearchProps = {
    value: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    onClose: () => void;
    busy: boolean;
    disabled?: boolean;
    disabledReason?: string;
};

type InfoChatBarProps = {
    name: string;
    chatType: "personalChat" | "group" | "channel";

    imageURL?: string;
    lastSeen?: string;
    search?: InfoChatBarSearchProps;
    children?: ReactNode; // Combine both InfoChatBarProps and InfoProps
};

function InfoChatBar({
    name,
    imageURL,
    lastSeen,
    chatType = "personalChat",
    search,
    children,
}: InfoChatBarProps) {
    const clearSelectedChat = useChatStore((state) => state.setSelectedChat);
    const [isOpen, setIsOpen] = useState(false);
    const openModal = () => setIsOpen(true);

    const handleOnClickArrow = (event: React.MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        clearSelectedChat(null);
    };

    const handleVoiceCallClick = (event: React.MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        openModal();
    };

    const handleVideoCallClick = (event: React.MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        openModal();
    };

    return (
        <>
            {isOpen && <Voicecall setIsOpen={setIsOpen} name={name} />}
            <div className="flex h-16 w-full items-center justify-between border-2 border-gray-200 bg-white px-5 dark:border-slate-800 dark:bg-black">
                <div className="flex gap-6 hover:bg-gray-200 hover:bg-opacity-45">
                    <button
                        className="rounded-full hover:bg-gray-300"
                        onClick={(event) => handleOnClickArrow(event)}
                        data-test="chatList-chatRoom-LeftArrowButton"
                    >
                        <LeftArrowIcon />
                    </button>
                    {imageURL ? (
                        <Image
                            data-test="chatList-chatRoom-image"
                            className="rounded-full"
                            src={imageURL as string}
                            alt="logo"
                            width={24}
                            height={24}
                        />
                    ) : (<div className="rounded-full object-cover" data-test="chatList-chat-avatar">
                        <Avatar name={name} />
                    </div>)}
                    <div className="flex flex-col">
                        <p className="font-semibold" data-test="chatList-chatRoom-name">
                            {name}
                        </p>
                        {(chatType === "personalChat" &&lastSeen) && (
                            <p className="text-gray-700" data-test="chatList-chatRoom-lastSeen">
                                {" "}
                                {`last seen was ${lastSeen} am`}
                            </p>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {search && (
                        <form
                            className="flex items-center gap-1"
                            onSubmit={(event) => {
                                event.preventDefault();
                                search.onSubmit();
                            }}
                        >
                            <input
                                aria-label="Search messages"
                                title={search.disabledReason}
                                type="text"
                                placeholder="Search messages"
                                value={search.value}
                                disabled={search.disabled}
                                onChange={(event) => search.onChange(event.target.value)}
                                className="w-40 rounded-full bg-[#f3f2f2] px-3 py-1 text-sm text-black focus:outline-none dark:bg-[#3E4146] dark:text-white"
                                data-test="chat-search-input"
                            />
                            <button
                                type="submit"
                                aria-label="Submit search"
                                disabled={search.disabled || search.busy}
                                className="text-gray-400 hover:text-blue-500 disabled:opacity-50"
                                data-test="chat-search-submit"
                            >
                                🔍
                            </button>
                            <button
                                type="button"
                                aria-label="Close search"
                                onClick={search.onClose}
                                className="text-gray-400 hover:text-blue-500"
                                data-test="chat-search-close"
                            >
                                ✕
                            </button>
                            {search.disabled && search.disabledReason && (
                                <span className="sr-only">{search.disabledReason}</span>
                            )}
                        </form>
                    )}
                    <div className="call-bar" onClick={handleVideoCallClick}>
                        <a>
                            <span>
                                <VideoCallIcon color="black" />
                            </span>
                        </a>
                    </div>
                    <div className="call-bar" onClick={handleVoiceCallClick}>
                        <a>
                            <span>
                                <VoiceCallIcon />
                            </span>
                        </a>
                    </div>
                    {children && <div className="call-bar">{children}</div>}
                </div>
            </div>
        </>
    );
}
InfoChatBar.PersonalDrop = <PersonalDropDownMenu />;

export default InfoChatBar;
