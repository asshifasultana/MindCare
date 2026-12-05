import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";

export const users=[
    {
        id: randomUUID(),
        name: "Demo Admin",
        email: "admin@example.test",
        passwordHash: bcrypt.hashSync("Admin123!", 10),
        role: "ADMIN",
    }
];

export function publicUser(user){
    return{
        id:user.id,
        name:user.name,
        email:user.email,
        role:user.role
    };
}