import {
  registerAccount,
  loginAccount,
  verifyAccountEmail,
  resendAccountOtp,
  forgotAccountPassword,
  resetAccountPassword,
} from "../services/account.service.js";

import { publicUser } from "../utils/public-user.js";

export async function register(req, res) {
  const user = await registerAccount(req.body);

  res.status(201).json({
    message: "OTP sent. Verify your email.",
    email: user.email,
    requiresVerification: true,
  });
}

export function verifyEmail(req, res) {
  const user = verifyAccountEmail(req.body);

  res.json({
    message: "Email verified. You can now sign in.",
    user: publicUser(user),
  });
}

export async function resendOtp(req, res) {
  await resendAccountOtp(req.body);

  res.json({
    message: "If an unverified account exists, an OTP has been sent.",
  });
}

export async function login(req, res) {
  const token = await loginAccount(req.body);

  res.json({ token });
}

export function getMe(req, res) {
  res.json({
    user: req.user,
  });
}

export function getClientMe(req, res) {
  res.json({
    message: "Welcome, client!",
    user: req.user,
  });
}

export function forgotPassword(req, res) {
  forgotAccountPassword(req.body);

  res.json({
    message:
      "If a verified account exists, a password reset code will be sent. " +
      "Allow up to a minute before requesting another code.",
  });
}

export async function resetPassword(req, res) {
  await resetAccountPassword(req.body);

  res.json({
    message: "Password reset successfully. Sign in with your new password.",
  });
}
