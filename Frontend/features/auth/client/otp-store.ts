"use client";

import { create } from "zustand";

type OtpContextType = "verifyAccount" | "resetPassword" | "mfa" | "changeEmail" | "";
type OtpState = {
  email: string;
  OTPContext: OtpContextType;
  challengeToken: string | null;
  setOTPContext: (context: OtpContextType, email: string, challengeToken?: string) => void;
  cleanOTPContext: () => void;
};

export const useOtpStore = create<OtpState>((set) => ({
  email: "",
  OTPContext: "",
  challengeToken: null,
  setOTPContext: (context, email, challengeToken) =>
    set({ OTPContext: context, email, challengeToken: challengeToken ?? null }),
  cleanOTPContext: () => set({ email: "", OTPContext: "", challengeToken: null }),
}));
