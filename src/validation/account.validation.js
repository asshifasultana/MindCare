import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(254);

const passwordSchema = z
  .string()
  .min(8)
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    {
      message: "Password must not exceed 72 bytes.",
    }
  );

function validate(schema) {
  return function (req, res, next) {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: result.error.issues[0].message,
      });
    }

    req.body = result.data;

    next();
  };
}

export const validateRegistration = validate(
  z.object({
    name: z.string().trim().min(1).max(100),
    email: emailSchema,
    password: passwordSchema,
  }).strict()
);

export const validateLogin = validate(
  z.object({
    email: emailSchema,
    password: passwordSchema,
  }).strict()
);

export const validateEmailVerification = validate(
  z.object({
    email: emailSchema,

    otp: z.string().regex(
      /^[0-9]{6}$/,
      "Enter a six-digit OTP."
    ),
  }).strict()
);

export const validateResendOtp = validate(
  z.object({
    email: emailSchema,
  }).strict()
);

export const validateForgotPassword = validate(
  z.object({
    email: emailSchema,
  }).strict()
);

export const validateResetPassword = validate(
  z.object({
    email: emailSchema,
    otp: z.string().regex(/^[0-9]{6}$/, "Enter a six-digit OTP."),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
    .strict()
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: "Passwords do not match.",
      path: ["confirmPassword"],
    })
);
