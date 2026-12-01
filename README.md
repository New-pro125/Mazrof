# Mazrof

A Telegram-inspired messaging app with a browser interface and a server behind it. You can chat with people one-to-one, run groups and channels, share media, and manage your account — much like the real thing, built as a full-stack learning project.

The frontend is built with Next.js and React. The backend is built with Express and TypeScript, using PostgreSQL and Redis.

Architecturally, the server uses a **module-based, object-oriented** design with **dependency injection**, and the client uses a **feature-based** design with **separated layers**.

Folder structure at a glance:

```text
Frontend/
  app/          pages and routes
  features/     one folder per feature (auth, chat, stories, ...)
  shared/       shared UI and helpers
  tests/        automated tests

backend/
  src/
    app/        startup and wiring
    core/       shared infrastructure
    modules/    feature modules (auth, messages, stories, ...)
  drizzle/      database migrations
  tests/        automated tests
```

## Installation and running

### Before you start

You will need:

- Node.js 24 or newer
- pnpm
- Docker (it runs the database, cache, and file storage on your machine)

### 1. Start the backend

Open a terminal in the project's outer folder and run:

```bash
cd backend
pnpm install --frozen-lockfile
cp .env.example .env
```

Open the new `backend/.env` file in a text editor and make these small changes:

- Set `APP_ORIGIN` and `APP_ORIGINS` to `http://localhost:3000` (the default points to a different port, and the app will not connect otherwise).
- Set `MFA_ENCRYPTION_KEY` using the command written next to it in the example file, or set `MFA_ENABLED=false` if you do not need two-step verification yet.
- For a simpler first run, you can set `NOTIFICATIONS_ENABLED=false`.

Then start the supporting services, prepare the database, and launch the server:

```bash
docker compose up -d postgres redis minio storage-init
pnpm run db:migrate
pnpm run dev
```

Leave this terminal open. The server is now running on `http://localhost:4000`.

### 2. Start the frontend

Open a second terminal in the outer folder and run:

```bash
cd Frontend
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

The example file already points the app at the local server (`NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`). If your `.env.local` is missing that line, add it.

Now open **http://localhost:3000** in your browser.

### Confirmation emails

Without an email service configured, confirmation and password-reset codes are printed in the backend terminal. If you prefer to read them in a mailbox, start the optional mail tool with `docker compose --profile tools up -d` from `backend`, then open `http://localhost:8025`.

## Features

These are the things you can actually do in the app today — both the website and the server support them:

- Create an account and sign in with email and password, or with a Google or GitHub account. Confirm your email with a code, reset a forgotten password, and enter a two-step verification code when one is required.
- Set up a profile with a display name, username, short bio, phone number, and photo. Change your email address, set your privacy preferences, block people you do not want to hear from, and review or end your active sessions.
- Chat with someone privately: send messages, reply to them, edit or delete your own, forward them into another chat, search within a conversation, mute a chat, and see how many messages you have missed and when your messages were read.
- Share photos, videos, and files in chats, and post short stories that disappear after a day.
- Create groups and channels, invite people with a link, browse the member list, and give other people admin rights. Members can talk freely in groups; in channels, admins publish posts and subscribers join the discussion with comments.
