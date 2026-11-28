export type MessageType = {
    text?: string | undefined;
    imageUrl?: string[] | undefined;
    createdAt?: string | undefined;
    videoUrl?: string[] | undefined;
    size?: string;
    documentUrl?: string | undefined;
    audioUrl?: string | undefined;
    type: "message" | "announcement";
    name?: string;
};
