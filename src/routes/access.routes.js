import { Router } from "express";
import { getAdmin, getShared } from "../controllers/access.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { adminOnly, adminOrClient } from "../middleware/authorize.js";

export const accessRouter = Router();

accessRouter.get("/admin", authenticate, adminOnly, getAdmin);
accessRouter.get("/shared", authenticate, adminOrClient, getShared);
