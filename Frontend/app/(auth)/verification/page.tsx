import { Suspense } from "react";

import { FormLoading, VerificationContainer } from "@/features/auth";
import { verifyEmailChangeAction } from "@/features/settings";

export default function VerificationPage() {
  return (
    <Suspense fallback={<FormLoading />}>
      <VerificationContainer onVerifyEmailChange={verifyEmailChangeAction} />
    </Suspense>
  );
}
