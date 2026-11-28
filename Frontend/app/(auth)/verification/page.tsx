import { FormLoading, VerificationContainer } from "@/features/auth";
import { Suspense } from "react";

export default function VerificationPage() {
  return (
    <Suspense fallback={<FormLoading />}>
      <VerificationContainer />
    </Suspense>
  );
}
