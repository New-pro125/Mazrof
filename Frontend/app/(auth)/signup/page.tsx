import { Oauth, SignUpFormContainer } from "@/features/auth";

export default function signup() {
  return (
    <SignUpFormContainer>
      <Oauth operation="Sign up" />
    </SignUpFormContainer>
  );
}
