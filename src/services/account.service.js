import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { jwtSecret } from "../config/auth.js";
import { createUser, findUserByEmail } from "../repositories/user.repository.js";

export async function registerAccount(input) {
  const passHash = await bcrypt.hash(input.password, 10);
  const existingUser = findUserByEmail(input.email);

  if (existingUser) {
    return null;
  }

  const newUser = {
    id: randomUUID(),
    name: input.name,
    email: input.email,
    passwordHash: passHash,
    role: "CLIENT",
  };

  return createUser(newUser);
}

export async function loginAccount(input) {
  const user = findUserByEmail(input.email);

  if (!user) {
    return null;
  }

  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);

  if (!passwordMatches) {
    return null;
  }

  const token = jwt.sign({}, jwtSecret, {
    subject: user.id,
    algorithm: "HS256",
    expiresIn: "1h",
  });

  return token;
}
