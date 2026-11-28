# swe-front-telegram

This is the front-end portion of the SWE (Software Engineering) project, designed to replicate some of the functionalities and style of Telegram.

## Setup Instructions

### Step 1: Install Dependencies

To get started, install all required dependencies using `npm`:

```bash
npm install
```

### Step 2: Running the Development Server

To start the application in development mode, use:

```bash
npm run dev
```

### Building the Application for Production

To prepare the application for production, use:

```bash
npm run build
```

### Running the Mock JSON Server

To start a mock JSON server that provides API data for the app, use:

```bash
npm run json-server
```

## Backend integration (auth slice)

- Copy `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` into `.env.local`.
- Start the backend from `../backend` on port 4000. Set `APP_ORIGIN=http://localhost:3000` (or include it in `APP_ORIGINS`) so CORS allows the Next origin.
- Keep `CAPTCHA_ENABLED=false` for this slice; the UI has no captcha widget yet.
- For social login, configure the backend OAuth provider credentials and `OAUTH_SUCCESS_REDIRECT=http://localhost:3000/api/auth/oauth/callback`.
- Access and refresh tokens live in httpOnly cookies named `access_token` and `refresh_token`; browser code never reads them.
- Backend register requires a 12–128 character password and a 5–32 character lowercase username; the UI requires at least 8 characters for login.
- For MFA-enabled social logins, set `OAUTH_MFA_REDIRECT=http://localhost:3000/verification`; the verification container seeds its OTP context from `?challenge=`.
- `POST /api/auth/password/reset` returns 204, so the reset toast uses the fixed description `Password updated`.
