import express from "express";
import { accountsRouter } from "./routes/account.routes.js";
import { accessRouter } from "./routes/access.routes.js";
import { notFound, errorHandler } from "./middleware/error-handler.js";

export const app = express();

app.use(express.json({ limit: "16kb" }));

app.use(function (req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api", accountsRouter);
app.use("/api", accessRouter);

app.use(notFound);
app.use(errorHandler);
