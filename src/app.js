// Learning workspace: write your Express app here.
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {randomUUID} from "node:crypto";
import { users, publicUser } from "./users.js";
import { authenticate, clientOnly, jwtSecret } from "./auth.js";

export const app= express();

app.use(express.json({limit:"16kb"}));

app.use(function(req, res, next){
    res.set("Cache-Control", "no-store");
    next();
});

app.post("/api/auth/register", async function(req,res){
    const body= req.body || {};

    const name= body.name;
    const email= body.email;
    const password= body.password;

    if(typeof name!=="string" ||
        typeof email!=="string" ||
        typeof password!=="string"
    )
    {
        return res.status(400).json({
            message: "name, email, password must be string",
        });
    }

    const clearName= name.trim();
    const clearEmail= email.trim().toLowerCase();

    if (
    clearName.length === 0 ||
    clearName.length > 100 ||
    !clearEmail.includes("@") ||
    clearEmail.length > 254 ||
    password.length < 8 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return res.status(400).json({
      message: "Check your name, email, and password length.",
    });
  }

  if(body.role!==undefined){
    return res.status(400).json({
        message: "you cannot choose role",
    });
  }

  const passHash= await bcrypt.hash(password, 10);

  const existingUser= users.find(function(user){
    return user.email===clearEmail;
  });

  if(existingUser){
    return res.status(409).json({
        message: "Registered Email already exists",
    });
  }

  const newUser={
    id:randomUUID(),
    name: clearName,
    email: clearEmail,
    passwordHash: passHash,
    role: "CLIENT",
  };

  users.push(newUser);

  return res.status(201).json({
    user: publicUser(newUser),
  });
});

app.post("/api/auth/login", async function(req, res){

    const body= req.body || {};

    const email= body.email;
    const password= body.password;

    if(typeof email!=="string" || typeof password !=="string"){
        return res.status(400).json({
            message: "Email & pass must be string",
        });

    }
    const clearEmail = email.trim().toLowerCase();

        const user= users.find(function(user){
            return user.email===clearEmail;
        });

        if(!user){
            return res.status(401).json({
                message: "Invalid email or password",
            });
        }

    const passwordMatches= await bcrypt.compare(password, user.passwordHash);

    if(!passwordMatches){
        return res.status(401).json({
            message: "Invalid email or password",
        });
    }

    const token = jwt.sign({}, jwtSecret,{
        subject: user.id,
        algorithm: "HS256",
        expiresIn: "1h",
    });

    return res.json({token: token});

});


// Any logged-in user can access this.
app.get("/api/me", authenticate, function (req, res) {
  res.json({
    user: req.user,
  });
});

// Only a logged-in CLIENT can access this.
app.get(
  "/api/client/me",
  authenticate,
  clientOnly,
  function (req, res) {
    res.json({
      message: "Welcome, client!",
      user: req.user,
    });
  }
);

// This route lets you demonstrate a 403 response.
app.get("/api/admin", authenticate, function (req, res) {
  if (req.user.role !== "ADMIN") {
    return res.status(403).json({
      message: "Only admins can access this route.",
    });
  }

  res.json({
    message: "Welcome, admin!",
    user: req.user,
  });
});

app.get("/api/shared", authenticate, function(req,res){
    if(req.user.role!=="ADMIN" && req.user.role!=="CLIENT"){
        return res.status(403).json({
            message:"Access denied",
        });

    }
    res.json({
            message: "Welcome!",
            user: req.user,
        });
});

app.use(function (req, res) {
  res.status(404).json({
    message: "Route not found.",
  });
});

app.use(function (error, req, res, next) {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      message: "Invalid JSON.",
    });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      message: "Request body too large.",
    });
  }

  console.error(error);

  res.status(500).json({
    message: "Something went wrong.",
  });
});
