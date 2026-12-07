import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";

import { jwtSecret } from "../config/auth.js";

import {
  createUser,
  findUserByEmail,
  updateUser,
} from "../repositories/user.repository.js";

import { httpError } from "../utils/http-error.js";

import {
  sendVerificationOtp,
  verifyVerificationOtp,
  sendPasswordResetOtp,
  verifyPasswordResetOtp,
} from "./otp.service.js";

import { sendPasswordChangedEmail } from "./mail.service.js";

export async function registerAccount(input) {
  if (findUserByEmail(input.email)) {
    throw httpError(
      409,
      "An account with this email already exists."
    );
  }

  const passwordHash = await bcrypt.hash(
    input.password,
    10
  );

  const user = createUser({
    id: randomUUID(),
    name: input.name,
    email: input.email,
    passwordHash,
    role: "CLIENT",
    emailVerified: false,
    tokenVersion: 0,
    createdAt: new Date().toISOString(),
  });

  await sendVerificationOtp(user);

  return user;
}

export function verifyAccountEmail(input) {
  const user = findUserByEmail(input.email);

  if (!user || user.emailVerified) {
    throw httpError(400, "OTP is invalid or expired.");
  }

  verifyVerificationOtp(user.id, input.otp);

  return updateUser(user.id, { emailVerified: true });
}

export async function resendAccountOtp(input) {
  const user = findUserByEmail(input.email);

  if (!user || user.emailVerified) {
    return;
  }

  await sendVerificationOtp(user);
}

export async function loginAccount(input) {
  const user = findUserByEmail(input.email);

  if (!user || !user.passwordHash) {
    throw httpError(401, "Invalid email or password.");
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash
  );

  if (!passwordMatches) {
    throw httpError(401, "Invalid email or password.");
  }

  if (!user.emailVerified) {
    throw httpError(
      403,
      "Verify your email before signing in."
    );
  }

  return issueAccountToken(user);
}

export function issueAccountToken(user) {
  return jwt.sign({ tokenVersion: user.tokenVersion }, jwtSecret, {
    subject: user.id,
    algorithm: "HS256",
    expiresIn: "1h",
  });
}

export function forgotAccountPassword(input) {
  const user = findUserByEmail(input.email);

  if (!user || !user.emailVerified) {
    return;
  }

  // Reply without waiting for SMTP, using the same response for all emails.
  void sendPasswordResetOtp(user).catch((error) => {
    if (error.statusCode !== 429) {
      console.error("Password reset email request failed:", error.message);
    }
  });
}

export async function resetAccountPassword(input) {
  const user = findUserByEmail(input.email);

  if (!user || !user.emailVerified) {
    throw httpError(400, "OTP is invalid or expired.");
  }

  // Consume before asynchronous hashing so concurrent requests cannot both
  // use the same reset code.
  verifyPasswordResetOtp(user.id, input.otp);

  const passwordHash = await bcrypt.hash(input.newPassword, 10);
  const updated = updateUser(user.id, {
    passwordHash,
    tokenVersion: user.tokenVersion + 1,
  }, user.tokenVersion);

  void sendPasswordChangedEmail(updated.email).catch(() => {
    // The mail service logs delivery failures. Keep the saved password change.
  });

  return updated;
}
