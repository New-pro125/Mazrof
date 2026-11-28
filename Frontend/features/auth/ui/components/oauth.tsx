"use client";

import { publicConfig } from "@/shared/config/env";
import { GitHubIcon, GoogleIcon } from "@/shared/ui/auth-icons";

type OAuthProps = { operation: "Login" | "Sign up" };

function Oauth({ operation }: OAuthProps) {
  return (
    <div>
      <div className="mt-6 space-y-3">
        <button className="auth-buttons gap-1" data-test="google-button">
          <GoogleIcon />
          <a href={`${publicConfig.apiBaseUrl}/api/auth/oauth/google`}>
            {operation} in with Google
          </a>
        </button>
        <button className="auth-buttons gap-1" data-test="github-button">
          <GitHubIcon />
          <a href={`${publicConfig.apiBaseUrl}/api/auth/oauth/github`}>
            {operation} in with Github
          </a>
        </button>
      </div>
    </div>
  );
}
export { Oauth };
