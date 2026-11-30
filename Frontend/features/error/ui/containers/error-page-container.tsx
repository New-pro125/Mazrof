"use client";
import { useRouter } from "next/navigation";

import { ErrorPage as ErrorPageView } from "../components/error-page";

export const ErrorPage = ({ message }: { message: string }) => {
  const router = useRouter();

  return (
    <ErrorPageView
      message={message}
      onRetry={() => {
        // Resets the state and re-fetches any server-side data
        router.refresh();
      }}
    />
  );
};
