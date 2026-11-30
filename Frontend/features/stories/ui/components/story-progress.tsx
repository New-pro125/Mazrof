export type StoryProgressProps = {
  count: number;
  index: number;
  progress: number;
  ownerName: string;
  reducedMotion: boolean;
};

/** Segmented progress rail: past stories are full, the current one advances. */
export function StoryProgress({
  count,
  index,
  progress,
  ownerName,
  reducedMotion,
}: StoryProgressProps) {
  const currentProgress = Math.min(Math.max(progress, 0), 1);

  return (
    <div
      data-test="story-progress"
      role="group"
      aria-label={`Story progress for ${ownerName}`}
      className="flex gap-1.5"
    >
      {Array.from({ length: count }, (_, segment) => {
        const width = segment < index ? 100 : segment === index ? currentProgress * 100 : 0;
        return (
          <div
            key={segment}
            data-test={segment === index ? "story-progress-current" : undefined}
            aria-hidden="true"
            className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"
          >
            <div
              className={
                reducedMotion
                  ? "h-full bg-white"
                  : "h-full bg-white transition-[width] duration-100 ease-linear"
              }
              style={{ width: `${width}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}
