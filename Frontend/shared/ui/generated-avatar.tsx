import { genAvatar } from "../lib/gen-avatar";

export function GeneratedAvatar({ name }: { name: string }) {
  const avatarLetter = genAvatar(name || "Normal");

  return (
    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-500 text-white">
      <span className="text-lg font-bold">{avatarLetter}</span>
    </div>
  );
}
