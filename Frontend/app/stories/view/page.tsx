import { StoryViewerPage } from "@/features/stories";

type StoriesViewPageProps = {
  searchParams?: { ownerId?: string | string[] };
};

export default function StoriesViewPage({ searchParams }: StoriesViewPageProps) {
  const ownerId = searchParams?.ownerId;
  const selectedOwnerId = Array.isArray(ownerId) ? (ownerId[0] ?? null) : (ownerId ?? null);

  return <StoryViewerPage ownerId={selectedOwnerId} />;
}
