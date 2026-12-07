# MindCare authentication learning lab

Express backend and responsive account UI with emailed registration OTPs, Google sign-in, JWT authentication, CLIENT/ADMIN authorization, and password recovery. Users are saved as readable JSON in `data/users.json`; no database installation is required.

## Setup

Run `npm ci` for a fresh checkout. Copy `.env.example` to `.env` if you do not already have one. Keep existing secrets when updating an existing setup.

Configure `PORT`, `JWT_SECRET`, `OTP_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM`. Generate separate random JWT and OTP secrets:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

For a Gmail sender, use `smtp.gmail.com`, port `587`, and the sender's app password. The email recipient can use any valid email domain. Secrets remain in `.env`, which is excluded from Git.

Start the server:

```powershell
npm run dev
```

Open `http://localhost:3000/` for sign-in, account creation, verification, password recovery, and your profile. Browser JWTs stay in memory; refreshing requires signing in again.

## Google sign-in setup

Google sign-in uses OpenID Connect with the OAuth 2.0 authorization code flow. The existing email/password features keep working when Google credentials are absent; the UI then marks Google sign-in unavailable.

In Google Cloud Console, configure Google Auth Platform branding/audience, create a **Web application** client, and register this exact authorized redirect URI:

```text
http://localhost:3000/api/auth/google/callback
```

Set these in `.env` and restart the backend:

```dotenv
GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
```

Add test users if required by your Google app's testing configuration. Use the same origin/port in your browser and callback configuration. Production callbacks must use HTTPS. These OAuth credentials are separate from the SMTP app password.

Click **Continue with Google** in the UI. New Google accounts still complete the emailed registration OTP; after verification, choose Google again. Google-only accounts have no local password until they explicitly create one through email recovery. Existing password users must sign in first and select **Connect Google** in their profile using the same email. Matching email addresses are never silently linked, and roles remain assigned by the server.

The backend uses browser-bound state, nonce, and PKCE; validates Google's ID token with the Google library; and identifies Google accounts by their stable `sub`. The callback redirects to the UI without putting a JWT in the URL. A one-time result is exchanged through an HttpOnly, SameSite=Lax cookie and a same-origin JSON POST. OAuth requests expire after 10 minutes; callback results expire after 60 seconds. These temporary records reset when the server restarts.

## User storage

On first startup, the backend creates `data/users.json` and seeds the local demo admin (`admin@example.test`, password `Admin123!`). The demo admin is created only when the file is missing. This credential is for the local learning lab.

Registration, email verification, and password resets save to this file. Passwords are bcrypt hashes; plaintext passwords and OTPs are never saved there. The backend writes a temporary file before replacing the main JSON file, and updates its in-memory state only after saving succeeds. Invalid existing JSON causes startup to fail instead of erasing the file.

Open the file in Notepad:

```powershell
notepad .\data\users.json
```

Stop the server before manually editing it, then restart to load edits. Keep backups of data you want to retain. `data/` is excluded from Git and is outside the publicly served directory. `MINDCARE_DATA_DIR` optionally overrides the storage directory; automated tests use separate temporary subdirectories.

This storage implementation supports one Node process. Users and verification status survive restarts. Pending OTPs and rate limits remain in memory and reset on restart. Accounts created before file storage was introduced must be registered once again.

## Routes

| Method | Route | Purpose/access |
| --- | --- | --- |
| POST | /api/auth/register | Create an unverified CLIENT and send its registration OTP |
| POST | /api/auth/verify-email | Verify the registration OTP |
| POST | /api/auth/resend-otp | Request a replacement registration OTP |
| POST | /api/auth/login | Verified email/password login; returns a one-hour JWT |
| POST | /api/auth/forgot-password | Request a password-reset OTP |
| POST | /api/auth/reset-password | Set a new password using its reset OTP |
| GET | /api/auth/google/config | Whether Google sign-in is configured; exposes no credentials |
| GET | /api/auth/google | Start Google sign-in in a browser |
| GET | /api/auth/google/callback | Google redirect callback |
| POST | /api/auth/google/exchange | Consume the browser-bound result once |
| POST | /api/auth/google/link | Authenticated start of Google account linking |
| GET | /api/me | Any authenticated, verified user |
| GET | /api/client/me | CLIENT only |
| GET | /api/admin | ADMIN only |
| GET | /api/shared | ADMIN or CLIENT |

Registration assigns CLIENT on the server and rejects a supplied role. Public user responses exclude password hashes and session-version fields.

## Direct Postman testing

Import `postman/MindCare.postman_collection.json`. It uses literal localhost URLs and the requested test mailbox; no Postman environment is needed. Send requests manually because email codes must be entered between steps. Replace token placeholders with JWTs from login responses.

1. Register using a real inbox and verify its emailed OTP within five minutes.
2. Log in and copy the token. Test `/api/me`, `/api/client/me`, `/api/admin`, and `/api/shared` with CLIENT and ADMIN tokens.
3. Request `/api/auth/forgot-password` for the verified account.
4. Read the email titled **Reset your MindCare password**.
5. Send `/api/auth/reset-password` with `email`, `otp`, `newPassword`, and `confirmPassword`.
6. Confirm the old password and old JWT fail, then log in with the new password.
7. Restart and confirm the account and new password still work.

Forgot-password returns the same generic response for unknown, unverified, and verified accounts. Email delivery runs in the background; a 200 response does not guarantee a message was delivered. Check server logs if email does not arrive. Requests during the 60-second cooldown or after five sends per purpose per hour also receive the generic response without sending another email. The shared authentication IP limiter can still return 429.

Registration and recovery codes are separate, expire after five minutes, allow five guesses, and are single use. Resetting a password increments the saved `tokenVersion`, invalidating existing JWTs. Previously issued JWTs without that field require a new login. With an unchanged JWT secret and token version, unexpired tokens now survive server restarts. Reset does not automatically log the user in; it also sends a password-change notification.

The UI uses these authentication routes and `/api/me`. Profile controls show connected sign-in methods and offer password recovery. Unsupported profile-editing/deletion controls have been replaced with these implemented account actions. Google consent is completed in the browser; existing authenticated API routes can still be checked in Postman.

## Automated checks

```powershell
npm test
```

Tests use isolated storage and mocked mail/Google services: they do not send emails, contact Google, or change real accounts. They cover persistence and reloads, authorization, password recovery, OTP limits and purpose separation, JWT revocation, concurrent reset requests, invalid storage, delivery failures, Google callback protections, and authenticated account linking.

