export function getAdmin(req, res) {
  res.json({
    message: "Welcome, admin!",
    user: req.user,
  });
}

export function getShared(req, res) {
  res.json({
    message: "Welcome!",
    user: req.user,
  });
}
