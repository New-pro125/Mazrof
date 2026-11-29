type MessageTextProps = {
  text?: string | undefined;
};

export function MessageText({ text }: MessageTextProps) {
  return <p className="container p-2">{text}</p>;
}
