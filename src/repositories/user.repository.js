import "dotenv/config";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { httpError } from "../utils/http-error.js";

const dataDirectory = process.env.MINDCARE_DATA_DIR
  ? resolve(process.env.MINDCARE_DATA_DIR)
  : fileURLToPath(new URL("../../data/", import.meta.url));

const usersFile = join(dataDirectory, "users.json");
const temporaryFile = join(dataDirectory, "users.json.tmp");

mkdirSync(dataDirectory, { recursive: true });

const storedUserSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  email: z.string().email().max(254),
  passwordHash: z.string().regex(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/).nullable(),
  googleSub: z.string().min(1).max(255).nullable().default(null),
  role: z.enum(["CLIENT", "ADMIN"]),
  emailVerified: z.boolean(),
  tokenVersion: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
}).strict();

let users = [];

function validateUsers(value) {
  const validated = z.array(storedUserSchema).parse(value);
  const ids = new Set(validated.map((user) => user.id));
  const emails = new Set(validated.map((user) => user.email));
  const googleIds = validated.filter((user) => user.googleSub).map((user) => user.googleSub);

  if (ids.size !== validated.length || emails.size !== validated.length) {
    throw new Error("Stored users contain duplicate IDs or emails.");
  }

  if (new Set(googleIds).size !== googleIds.length) {
    throw new Error("Stored users contain duplicate Google identities.");
  }
  if (validated.some((user) => !user.passwordHash && !user.googleSub)) {
    throw new Error("A stored user must have a password or Google sign-in.");
  }

  return validated;
}

function saveUsers(nextUsers) {
  const validated = validateUsers(nextUsers);

  // Synchronous writes serialize updates within this single Node process.
  // Replace the main file only after the complete JSON has been written.
  writeFileSync(temporaryFile, JSON.stringify(validated, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  renameSync(temporaryFile, usersFile);
  users = validated;
}

try {
  const text = readFileSync(usersFile, "utf8").replace(/^\uFEFF/, "");
  users = validateUsers(JSON.parse(text));
} catch (error) {
  // A malformed or unreadable existing file must never be replaced by a seed.
  if (error.code !== "ENOENT") {
    throw error;
  }

  saveUsers([{
    id: randomUUID(),
    name: "Demo Admin",
    email: "admin@example.test",
    passwordHash: bcrypt.hashSync("Admin123!", 10),
    role: "ADMIN",
    emailVerified: true,
    tokenVersion: 0,
    createdAt: new Date().toISOString(),
  }]);
}

export function findUserByEmail(email) {
  const user = users.find((user) => user.email === email);
  return user ? { ...user } : undefined;
}

export function findUserById(id) {
  const user = users.find((user) => user.id === id);
  return user ? { ...user } : undefined;
}

export function findUserByGoogleSub(sub) {
  const user = users.find((user) => user.googleSub === sub);
  return user ? { ...user } : undefined;
}

export function createUser(user) {
  if (findUserByEmail(user.email)) {
    throw httpError(409, "An account with this email already exists.");
  }

  saveUsers([...users, user]);
  return findUserById(user.id);
}

export function updateUser(id, changes, expectedTokenVersion) {
  const index = users.findIndex((user) => user.id === id);

  if (index === -1) {
    throw httpError(404, "User not found.");
  }

  const current = users[index];

  if (
    expectedTokenVersion !== undefined &&
    current.tokenVersion !== expectedTokenVersion
  ) {
    throw httpError(409, "Account changed. Request a new reset code.");
  }

  const nextUsers = [...users];
  nextUsers[index] = { ...current, ...changes, id: current.id };
  saveUsers(nextUsers);

  return findUserById(id);
}
