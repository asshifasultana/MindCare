import {
  googleCookieOptions, googleEnabled, googleOrigin,
} from "../config/google.js";
import {
  beginGoogleAuth, completeGoogleAuth, storeGoogleResult, consumeGoogleResult,
} from "../services/google.service.js";
import { findUserById } from "../repositories/user.repository.js";

const cookieName = "mindcare_google";

function browserIdFrom(req) {
  const cookie = req.headers.cookie?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  const value = cookie?.slice(cookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(value || "") ? value : undefined;
}

function setBrowserCookie(res, browserId) {
  res.cookie(cookieName, browserId, { ...googleCookieOptions, maxAge: 10 * 60 * 1000 });
}

export function googleConfig(req, res) {
  res.json({ enabled: googleEnabled });
}

export function requireGoogleOrigin(req, res, next) {
  if (req.get("origin") !== googleOrigin || !req.is("application/json")) {
    return res.status(403).json({ message: "Request origin is not allowed." });
  }
  next();
}

export function startGoogle(req, res) {
  const result = beginGoogleAuth();
  setBrowserCookie(res, result.browserId);
  res.redirect(result.url);
}

export function linkGoogle(req, res) {
  const result = beginGoogleAuth(findUserById(req.user.id));
  setBrowserCookie(res, result.browserId);
  res.json({ url: result.url });
}

export async function googleCallback(req, res) {
  const browserId = browserIdFrom(req);
  if (!browserId) return res.redirect("/?google=error");

  try {
    const body = await completeGoogleAuth(browserId, req.query);
    storeGoogleResult(browserId, 200, body);
  } catch (error) {
    const expected = [400, 401, 403, 409, 429, 503].includes(error.statusCode);
    if (!expected) console.error("Google sign-in failed.");
    storeGoogleResult(browserId, expected ? error.statusCode : 500, {
      message: expected ? error.message : "Google sign-in could not be completed. Please try again.",
    });
  }

  // The URL contains no JWT, ID token, or authorization code. The UI consumes
  // a short-lived result using the same HttpOnly browser cookie.
  res.redirect("/?google=complete");
}

export function exchangeGoogle(req, res) {
  const browserId = browserIdFrom(req);
  res.clearCookie(cookieName, googleCookieOptions);
  const result = consumeGoogleResult(browserId);
  res.status(result.status).json(result.body);
}
