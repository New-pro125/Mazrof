import { create } from "zustand";
import { BlockUsers, FirstTimeChat, useWhoAmIType, WhoAmI } from "@/types/user";

const useBlockUsers = create<BlockUsers>((set) => ({
    blockUsers: null,
    setBlockUsers: (userList) => {
        set({ blockUsers: userList });
    },
    removeBlockUser: (user) => {
        set((state) => ({
            blockUsers: state.blockUsers
                ? state.blockUsers.filter((blockUser) => blockUser.id !== user.id)
                : null,
        }));
    },
}));

const useIsFirstTimeChat = create<FirstTimeChat>((set) => ({
    isFirstTime: false,
    setIsFirstTime: (newIsFirst: boolean) => set({ isFirstTime: newIsFirst }),
}));
const useWhoAmI = create<useWhoAmIType>((set) => ({
    user: null,
    setWhoAmI: (newUser: WhoAmI) => set({ user: newUser }),
}));
export { useBlockUsers, useIsFirstTimeChat, useWhoAmI };
