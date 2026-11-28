/* eslint-disable @typescript-eslint/no-unused-vars */
"use client";
import { ChannelData } from "@/types/channel";
import { GroupData } from "@/types/group";
import {
    Channel,
    Contact,
    Group,
    SetShowGlobalSearch,
    ShowGlobalSearch,
    User,
} from "@/types/SideBar";
import { SecondUser } from "@/types/user";
import Image from "next/image";
import { useEffect, useState } from "react";
export default function ContactsSearchBar({
    showGlobalSearch,
    setShowGlobalSearch,
    onSearch,
}: {
    showGlobalSearch: ShowGlobalSearch;
    setShowGlobalSearch: SetShowGlobalSearch;
    onSearch: (contacts: {
        users: SecondUser[];
        groups: GroupData[];
        channels: ChannelData[];
    }) => void;
}) {
    const [isLoading, setIsLoading] = useState(false);
    const [query, setQuery] = useState("");

    async function handleSendQuery() {
        if (!query.trim()) return;
        setIsLoading(true);
        try {
            onSearch({ users: [], groups: [], channels: [] });
        } finally {
            setIsLoading(false);
        }
    }

    return (
        <header className="flex items-center justify-between bg-[#fcfcfc] p-4 shadow-md dark:bg-[#2C2F33]">
            <div className="relative mx-4 flex flex-row space-x-6">
                <button onClick={() => setShowGlobalSearch(!showGlobalSearch)}>
                    <Image
                        src="/images/left-arrow.gif"
                        width={50}
                        height={50}
                        alt="back arrow"
                        className="rounded-full"
                    ></Image>
                </button>
                <input
                    type="text"
                    placeholder="Search Contacts"
                    className="w-full rounded-full bg-[#f3f2f2] px-4 py-2 text-black focus:outline-none dark:bg-[#3E4146] dark:text-white"
                    onChange={(e) => setQuery(e.target.value)}
                />
                <button
                    onClick={handleSendQuery}
                    disabled={isLoading || !query.trim()}
                    className={`rounded-full bg-blue-500 p-2 text-white ${
                        isLoading || !query.trim() ? "opacity-50" : "hover:bg-blue-600"
                    }`}
                >
                    {isLoading ? "🔄" : "🔍"}
                </button>
            </div>
        </header>
    );
}
