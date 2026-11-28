import { FormLoading, LoginFormContainer, Oauth } from "@/features/auth";
import { Suspense } from "react";

export default function Login() {
  return (
    <Suspense fallback={<FormLoading />}>
      <LoginFormContainer>
        <Oauth operation="Login" />
      </LoginFormContainer>
    </Suspense>
  );
}
