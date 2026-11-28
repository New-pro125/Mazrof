import { Suspense } from "react";

import { FormLoading, LoginFormContainer, Oauth } from "@/features/auth";

export default function Login() {
  return (
    <Suspense fallback={<FormLoading />}>
      <LoginFormContainer>
        <Oauth operation="Login" />
      </LoginFormContainer>
    </Suspense>
  );
}
