# MindCare JWT learning lab

Build an Express backend with JWT authentication and role-based authorization, then test it in Postman. User accounts belong in a normal JavaScript array. There is no database, ORM, migration, or file persistence. Restarting the server clears all accounts.

The backend implementation is intentionally empty so you can type it yourself. The frontend remains in `public/`. The two starter files in `src/` contain comments only; no API server runs until you implement it.

## Setup

The dependencies are already available in this workspace. For a fresh checkout, use `npm ci` and copy `.env.example` to `.env`.

Keep your existing JWT secret. If you need one, generate it with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set `JWT_SECRET` in `.env` to the generated value and set `PORT=3000`. No database commands are needed.

## Files to write

- `src/users.js`: export the users array and a function that returns public user fields.
- `src/auth.js`: verify JWTs, find the current user in the array, and check allowed roles.
- `src/app.js`: parse and validate requests, register CLIENT users, check passwords, issue JWTs, and define protected routes.
- `src/server.js`: start the Express application.

Registration must assign the CLIENT role on the server. Store bcrypt password hashes in the array and omit them from API responses. JWTs expire after one hour. Authorization reads the current role from the array.

## Planned routes

| Method | Route | Access |
| --- | --- | --- |
| POST | /api/auth/register | Public; creates a CLIENT account |
| POST | /api/auth/login | Public; returns a JWT |
| GET | /api/me | Any authenticated user |
| GET | /api/client/me | CLIENT only |
| GET | /api/admin | ADMIN only; demonstrates a CLIENT receiving 403 |

No admin registration endpoint is part of this exercise.

After writing the implementation, run `npm run dev`. Import `postman/MindCare.postman_collection.json` and run its requests in order against `http://localhost:3000`. They check registration, login, protected access, 401, 403, duplicate email, and rejected role input.

Restarting the server also makes previously issued tokens unusable because their users are no longer in the array. Register and log in again after each restart. The old automated backend tests were removed with the implementation; `npm test` has no tests until you write new ones.

