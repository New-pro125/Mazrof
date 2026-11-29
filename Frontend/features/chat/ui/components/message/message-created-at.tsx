type MessageCreatedAtProps = {
  createdAt?: string | undefined;
};

export function MessageCreatedAt({ createdAt }: MessageCreatedAtProps) {
  return (
    <p className="w-full px-2 text-end">
      {new Date(createdAt as string).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "numeric",
        hour12: true,
      })}
    </p>
  );
}
