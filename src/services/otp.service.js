import {
  createHmac,
  randomInt,
  timingSafeEqual,
} from "node:crypto";

import { otpSecret } from "../config/otp.js";
import { httpError } from "../utils/http-error.js";
import {
  sendOtpEmail,
  sendPasswordResetOtpEmail,
} from "./mail.service.js";

const otpRecords = new Map();

const OTP_LIFETIME = 5 * 60 * 1000;
const RESEND_COOLDOWN = 60 * 1000;
const SEND_WINDOW = 60 * 60 * 1000;

const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_HOUR = 5;

function recordKey(userId, purpose) {
  return `${purpose}:${userId}`;
}

function createDigest(key, otp) {
  return createHmac("sha256", otpSecret)
    .update(`${key}:${otp}`)
    .digest();
}

function removeOldRecords(now) {
  for (const [userId, record] of otpRecords) {
    if (
      !record.sending &&
      now - record.windowStartedAt >= SEND_WINDOW
    ) {
      otpRecords.delete(userId);
    }
  }
}

async function sendOtp(user, purpose, sendEmail) {
  const now = Date.now();

  removeOldRecords(now);

  const key = recordKey(user.id, purpose);
  const previous = otpRecords.get(key);

  if (previous?.sending) {
    throw httpError(
      429,
      "An OTP email is already being sent."
    );
  }

  if (
    previous &&
    now - previous.sentAt < RESEND_COOLDOWN
  ) {
    throw httpError(
      429,
      "Wait 60 seconds before requesting another OTP."
    );
  }

  if (
    previous &&
    previous.sendCount >= MAX_SENDS_PER_HOUR
  ) {
    throw httpError(
      429,
      "OTP email limit reached. Try again later."
    );
  }

  const otp = String(randomInt(100000, 1000000));

  const record = {
    digest: createDigest(key, otp),
    expiresAt: now + OTP_LIFETIME,
    attempts: 0,
    sentAt: now,
    windowStartedAt: previous?.windowStartedAt ?? now,
    sendCount: (previous?.sendCount ?? 0) + 1,
    sending: true,
  };

  otpRecords.set(key, record);

  try {
    await sendEmail(user.email, otp);
  } catch (error) {
    record.digest = null;

    throw error;
  } finally {
    record.sending = false;
  }
}

function verifyOtp(userId, otp, purpose) {
  const key = recordKey(userId, purpose);
  const record = otpRecords.get(key);

  if (
    !record ||
    record.sending ||
    !record.digest ||
    record.expiresAt <= Date.now()
  ) {
    throw httpError(400, "OTP is invalid or expired.");
  }

  if (record.attempts >= MAX_ATTEMPTS) {
    throw httpError(
      429,
      "Too many incorrect attempts. Request a new OTP."
    );
  }

  record.attempts += 1;

  const submittedDigest = createDigest(key, otp);

  if (!timingSafeEqual(record.digest, submittedDigest)) {
    throw httpError(400, "OTP is invalid or expired.");
  }

  // Prevent the same OTP from being used again.
  record.digest = null;
}

export function sendVerificationOtp(user) {
  return sendOtp(user, "verify-email", sendOtpEmail);
}

export function verifyVerificationOtp(userId, otp) {
  verifyOtp(userId, otp, "verify-email");
}

export function sendPasswordResetOtp(user) {
  return sendOtp(user, "reset-password", sendPasswordResetOtpEmail);
}

export function verifyPasswordResetOtp(userId, otp) {
  verifyOtp(userId, otp, "reset-password");
}
