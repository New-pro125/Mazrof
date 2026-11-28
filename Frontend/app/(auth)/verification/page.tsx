import { Suspense } from "react";

import { FormLoading, VerificationContainer } from "@/features/auth";

export default function VerificationPage() {
  return (
    <Suspense fallback={<FormLoading />}>
      <VerificationContainer />
    </Suspense>
  );
}
