declare module "*.jpg" {
    const src: string;
    export default src;
}

declare module "@/types/channel" {
    export type ChannelData = {
        id: number;
        invitationLink: string;
        community: {
            imageURL: string;
            name: string;
            privacy: boolean;
        };
        canAddComments: boolean;
        image?: string;
        name?: string;
    };
}

declare module "@/types/group" {
    export type GroupData = {
        id: number;
        groupSize: number;
        community: {
            name: string;
            privacy: boolean;
            imageURL: string;
        };
        image?: string;
        name?: string;
    };
}

declare module "@/hooks/useUsers" {
    export const useUsers: (...args: unknown[]) => {
        users: Array<{ id: number | string; username?: string }>;
        isLoading: boolean;
        error: string | null;
    };
}

declare module "@/shared/client/keys" {
    export function generateKeyPair(...args: unknown[]): unknown;
    export function encryptMessage(...args: unknown[]): unknown;
    export function decryptMessage(...args: unknown[]): unknown;
}
