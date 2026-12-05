import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";

const users = [
  {
    id: randomUUID(),
    name: "Demo Admin",
    email: "admin@example.test",
    passwordHash: bcrypt.hashSync("Admin123!", 10),
    role: "ADMIN",
  },
];

export function findUserByEmail(email) {
  return users.find(function (user) {
    return user.email === email;
  });
}

export function findUserById(id) {
  return users.find(function (user) {
    return user.id === id;
  });
}

export function createUser(user) {
  users.push(user);
  return user;
}
