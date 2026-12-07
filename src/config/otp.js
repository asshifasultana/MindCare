import "dotenv/config";

export const otpSecret= process.env.OTP_SECRET;

if (!otpSecret || otpSecret.length < 32) {
  throw new Error("OTP_SECRET must contain at least 32 characters.");
}