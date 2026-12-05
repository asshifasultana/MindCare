import "dotenv/config";
import jwt from "jsonwebtoken";
import {users, publicUser} from "./users.js";

export const jwtSecret = process.env.JWT_SECRET;

if(!jwtSecret || jwtSecret.length<32){
    throw new Error("JWT Token must contain at least 32 characters");
}

export function authenticate(req, res, next){
    const authorization= req.headers.authorization;

    if(!authorization || !authorization.startsWith("Bearer ")){
        return res.status(401).json({
            message:"Please send a Bearer token"
        });
    }

    const token=authorization.slice(7);
    let payload;

    try{
        payload=jwt.verify(token, jwtSecret, {
            algorithms: ["HS256"],
        });
    }
    catch(error){
        return res.status(401).json({
            message: "Token is invalid or expired"
        });
    }

    if(!payload || typeof payload.sub!=="string" || !Number.isInteger(payload.exp)){
        return res.status(401).json({
            message: "Invalid token"
        });
    }

    const user= users.find(function(user){
        return user.id===payload.sub;
    });

    if(!user){
        return res.status(401).json({
            message: "User not found. Registration and login required"
        });

    }

    req.user= publicUser(user);
    next();
}

  export function clientOnly(req, res, next){
        if(req.user.role!=='CLIENT'){
            return res.status(403).json({
                message: "Only Clients can access this",
            });
        }
        next();
    }
