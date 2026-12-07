import jwt from "jsonwebtoken";
import { jwtSecret } from "../config/auth.js";
import { findUserById } from "../repositories/user.repository.js";
import { publicUser } from "../utils/public-user.js";

export function authenticate(req, res, next) {
  const authorization = req.headers.authorization;

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Please send a Bearer token",
    });
  }

  const token = authorization.slice(7);
  let payload;

  try {
    payload = jwt.verify(token, jwtSecret, {
      algorithms: ["HS256"],
    });
  } catch (error) {
    return res.status(401).json({
      message: "Token is invalid or expired",
    });
  }

  if (!payload || typeof payload.sub !== "string" || !Number.isInteger(payload.exp)) {
    return res.status(401).json({
      message: "Invalid token",
    });
  }

  const user = findUserById(payload.sub);

  if (!user) {
    return res.status(401).json({
      message: "User not found. Registration and login required",
    });
  }

  if (
    !Number.isInteger(payload.tokenVersion) ||
    payload.tokenVersion !== user.tokenVersion
  ) {
    return res.status(401).json({
      message: "Session expired. Sign in again.",
    });
  }

  if (!user.emailVerified) {
    return res.status(403).json({
      message: "Verify your email before accessing this route.",
    });
  }

  req.user = publicUser(user);
  next();
}
