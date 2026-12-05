import { Router } from "express";
import { register, login, getMe, getClientMe } from "../controllers/account.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { clientOnly } from "../middleware/authorize.js";
import { validateRegistration, validateLogin } from "../validation/account.validation.js";

export const accountsRouter = Router();

accountsRouter.post("/auth/register", validateRegistration, register);
accountsRouter.post("/auth/login", validateLogin, login);
accountsRouter.get("/me", authenticate, getMe);
accountsRouter.get("/client/me", authenticate, clientOnly, getClientMe);
