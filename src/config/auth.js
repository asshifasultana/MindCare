import "dotenv/config";

export const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error("JWT Token must contain at least 32 characters");
}
