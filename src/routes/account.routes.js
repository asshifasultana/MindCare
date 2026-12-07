import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  googleConfig, startGoogle, googleCallback, exchangeGoogle,
  requireGoogleOrigin, linkGoogle,
} from "../controllers/google.controller.js";

import {
  register,
  login,
  verifyEmail,
  resendOtp,
  getMe,
  getClientMe,
  forgotPassword,
  resetPassword,
} from "../controllers/account.controller.js";

import {
  validateRegistration,
  validateLogin,
  validateEmailVerification,
  validateResendOtp,
  validateForgotPassword,
  validateResetPassword,
} from "../validation/account.validation.js";

import {
  authenticate,
} from "../middleware/authenticate.js";

import {
  clientOnly,
} from "../middleware/authorize.js";

export const accountsRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    message: "Too many authentication requests. Try again later.",
  },
});

accountsRouter.use("/auth", authLimiter);

accountsRouter.get("/auth/google/config", googleConfig);
accountsRouter.get("/auth/google", startGoogle);
accountsRouter.get("/auth/google/callback", googleCallback);
accountsRouter.post("/auth/google/exchange", requireGoogleOrigin, exchangeGoogle);
accountsRouter.post("/auth/google/link", requireGoogleOrigin, authenticate, linkGoogle);

accountsRouter.post(
  "/auth/register",
  validateRegistration,
  register
);

accountsRouter.post(
  "/auth/verify-email",
  validateEmailVerification,
  verifyEmail
);

accountsRouter.post(
  "/auth/resend-otp",
  validateResendOtp,
  resendOtp
);

accountsRouter.post(
  "/auth/login",
  validateLogin,
  login
);

accountsRouter.post(
  "/auth/forgot-password",
  validateForgotPassword,
  forgotPassword
);

accountsRouter.post(
  "/auth/reset-password",
  validateResetPassword,
  resetPassword
);

accountsRouter.get(
  "/me",
  authenticate,
  getMe
);

accountsRouter.get(
  "/client/me",
  authenticate,
  clientOnly,
  getClientMe
);
