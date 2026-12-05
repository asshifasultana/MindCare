export function validateRegistration(req, res, next) {
  const body = req.body || {};
  const name = body.name;
  const email = body.email;
  const password = body.password;

  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string"
  ) {
    return res.status(400).json({
      message: "name, email, password must be string",
    });
  }

  const clearName = name.trim();
  const clearEmail = email.trim().toLowerCase();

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

  if (body.role !== undefined) {
    return res.status(400).json({
      message: "you cannot choose role",
    });
  }

  req.body = { name: clearName, email: clearEmail, password: password };
  next();
}

export function validateLogin(req, res, next) {
  const body = req.body || {};
  const email = body.email;
  const password = body.password;

  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({
      message: "Email & pass must be string",
    });
  }

  const clearEmail = email.trim().toLowerCase();
  req.body = { email: clearEmail, password: password };
  next();
}
