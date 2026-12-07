import { createHash, randomBytes, randomUUID } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import {
  googleClientId, googleClientSecret, googleRedirectUri, googleEnabled,
} from "../config/google.js";
import {
  createUser, findUserByEmail, findUserByGoogleSub, findUserById, updateUser,
} from "../repositories/user.repository.js";
import { issueAccountToken } from "./account.service.js";
import { sendVerificationOtp } from "./otp.service.js";
import { httpError } from "../utils/http-error.js";

const client = new OAuth2Client({
  clientId: googleClientId,
  clientSecret: googleClientSecret,
  redirectUri: googleRedirectUri,
});

const requests = new Map();
const results = new Map();
const REQUEST_LIFETIME = 10 * 60 * 1000;
const RESULT_LIFETIME = 60 * 1000;

function pruneExpired() {
  for (const records of [requests, results]) {
    for (const [key, record] of records) {
      if (record.expiresAt <= Date.now()) records.delete(key);
    }
  }
}

export function beginGoogleAuth(linkUser) {
  if (!googleEnabled) {
    throw httpError(503, "Google sign-in is currently unavailable. Use email and password.");
  }

  pruneExpired();
  const browserId = randomBytes(32).toString("hex");
  const state = randomBytes(32).toString("hex");
  const nonce = randomBytes(32).toString("hex");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");

  requests.set(browserId, {
    state, nonce, codeVerifier,
    linkUserId: linkUser?.id,
    tokenVersion: linkUser?.tokenVersion,
    expiresAt: Date.now() + REQUEST_LIFETIME,
  });

  const url = client.generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    access_type: "online",
    prompt: "select_account",
  });

  return { browserId, url };
}

export async function completeGoogleAuth(browserId, query) {
  const pending = requests.get(browserId);

  if (
    !pending || pending.expiresAt <= Date.now() ||
    typeof query.state !== "string" || query.state !== pending.state
  ) {
    throw httpError(401, "Google sign-in expired or could not be verified. Please try again.");
  }

  // Consume the browser-bound request before contacting Google.
  requests.delete(browserId);

  if (query.error) {
    throw httpError(400, "Google sign-in was cancelled. You can try again.");
  }
  if (typeof query.code !== "string" || query.code.length > 4096) {
    throw httpError(400, "Google did not return a valid sign-in code.");
  }

  let identity;
  try {
    const { tokens } = await client.getToken({
      code: query.code,
      codeVerifier: pending.codeVerifier,
    });
    if (!tokens.id_token) throw new Error("Missing ID token");
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: googleClientId,
    });
    identity = ticket.getPayload();
  } catch {
    throw httpError(401, "Google sign-in could not be verified. Please try again.");
  }

  if (
    !identity || identity.nonce !== pending.nonce ||
    typeof identity.sub !== "string" || !identity.sub ||
    typeof identity.email !== "string" || identity.email_verified !== true
  ) {
    throw httpError(401, "Google did not return a verified identity.");
  }

  const email = identity.email.trim().toLowerCase();
  let user = findUserByGoogleSub(identity.sub);

  if (pending.linkUserId) {
    const existing = findUserById(pending.linkUserId);
    if (!existing || existing.tokenVersion !== pending.tokenVersion || !existing.emailVerified) {
      throw httpError(401, "Your session changed. Sign in again before connecting Google.");
    }
    if (existing.email !== email) {
      throw httpError(409, "Choose the Google account with the same email as your MindCare account.");
    }
    if ((user && user.id !== existing.id) || (existing.googleSub && existing.googleSub !== identity.sub)) {
      throw httpError(409, "This account is already connected to a different Google identity.");
    }
    user = updateUser(existing.id, { googleSub: identity.sub }, existing.tokenVersion);
    return { token: issueAccountToken(user), linked: true };
  }

  if (user && user.email !== email) {
    throw httpError(409, "Your Google email has changed. Use account recovery to get help.");
  }

  if (!user) {
    if (findUserByEmail(email)) {
      throw httpError(409, "This email already has an account. Sign in with your password, then connect Google from your account.");
    }
    user = createUser({
      id: randomUUID(),
      name: identity.name?.trim().slice(0, 100) || email.split("@")[0],
      email,
      googleSub: identity.sub,
      passwordHash: null,
      role: "CLIENT",
      emailVerified: false,
      tokenVersion: 0,
      createdAt: new Date().toISOString(),
    });
    await sendVerificationOtp(user);
  }

  if (!user.emailVerified) {
    return { requiresVerification: true, email: user.email, signInMethod: "google" };
  }

  return { token: issueAccountToken(user) };
}

export function storeGoogleResult(browserId, status, body) {
  pruneExpired();
  results.set(browserId, { status, body, expiresAt: Date.now() + RESULT_LIFETIME });
}

export function consumeGoogleResult(browserId) {
  const result = results.get(browserId);
  results.delete(browserId);

  if (!result || result.expiresAt <= Date.now()) {
    throw httpError(401, "Google sign-in expired. Please try again.");
  }
  return result;
}
