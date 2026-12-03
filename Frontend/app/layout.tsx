import type { Metadata } from "next";
import localFont from "next/font/local";

import "./globals.css";
import { E2eeBootstrapProvider } from "@/features/e2ee";
import { SettingsProvider, type SettingsSnapshot } from "@/features/settings";
import { getSettingsSnapshot } from "@/features/settings/index.server";
import { SessionProvider } from "@/shared/client/session";
import { getSession } from "@/shared/server/auth";
import { Toaster } from "@/shared/ui/toaster";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});
export const metadata: Metadata = {
  title: "Mazrof Web",
  description:
    "Mazrof is a cloud-based mobile messaging app and website with a focus on security and speed.",
};

const fallbackSnapshot: SettingsSnapshot = {
  viewer: {
    id: "",
    email: "",
    displayName: "",
    username: null,
    bio: null,
    phone: null,
    avatarKey: null,
    avatarUrl: null,
    avatarUrlExpiresAt: null,
    pendingEmail: null,
    emailVerifiedAt: null,
  },
  privacy: {
    profilePhotoVisibility: "everyone",
    lastSeenVisibility: "everyone",
    storiesVisibility: "everyone",
    readReceiptsEnabled: true,
  },
  blockedUsers: [],
  sessions: [],
  storage: { autoDownloadSizeLimit: 50, maxLimitFileSize: 50 },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  let initial = fallbackSnapshot;
  let initialError: string | null = null;

  if (session) {
    try {
      initial = await getSettingsSnapshot();
    } catch {
      initialError = "Settings could not be loaded. Retry from the settings panel.";
    }
  }

  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <link rel="icon" href="/images/logo.jpg" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <SessionProvider session={session}>
          <E2eeBootstrapProvider session={session}>
            <SettingsProvider initial={initial} initialError={initialError}>
              {children}
            </SettingsProvider>
          </E2eeBootstrapProvider>
        </SessionProvider>
        <Toaster />
      </body>
    </html>
  );
}
