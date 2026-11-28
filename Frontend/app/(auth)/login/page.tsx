import { LoginFormContainer, Oauth } from "@/features/auth";

export default function Login() {
  return (
    <LoginFormContainer>
      <Oauth operation="Login" />
    </LoginFormContainer>
  );
}
