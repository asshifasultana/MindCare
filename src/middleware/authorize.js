export function clientOnly(req, res, next) {
  if (req.user.role !== "CLIENT") {
    return res.status(403).json({
      message: "Only Clients can access this",
    });
  }

  next();
}

export function adminOnly(req, res, next) {
  if (req.user.role !== "ADMIN") {
    return res.status(403).json({
      message: "Only admins can access this route.",
    });
  }

  next();
}

export function adminOrClient(req, res, next) {
  if (req.user.role !== "ADMIN" && req.user.role !== "CLIENT") {
    return res.status(403).json({
      message: "Access denied",
    });
  }

  next();
}
