import "dotenv/config";

export const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
export const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
export const googleRedirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() ||
  `http://localhost:${process.env.PORT || 3000}/api/auth/google/callback`;

export const googleEnabled = Boolean(googleClientId && googleClientSecret);
const redirectUrl = new URL(googleRedirectUri);
export const googleOrigin = redirectUrl.origin;

export const googleCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: redirectUrl.protocol === "https:",
  path: "/api/auth/google",
};
