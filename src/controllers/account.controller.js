import { registerAccount, loginAccount } from "../services/account.service.js";
import { publicUser } from "../utils/public-user.js";

export async function register(req, res) {
  const user = await registerAccount(req.body);

  if (!user) {
    return res.status(409).json({
      message: "Registered Email already exists",
    });
  }

  return res.status(201).json({
    user: publicUser(user),
  });
}

export async function login(req, res) {
  const token = await loginAccount(req.body);

  if (!token) {
    return res.status(401).json({
      message: "Invalid email or password",
    });
  }

  return res.json({ token: token });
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
