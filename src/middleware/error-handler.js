export function notFound(req, res) {
  res.status(404).json({
    message: "Route not found.",
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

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

  if (
    Number.isInteger(error.statusCode) &&
    error.statusCode >= 400 &&
    error.statusCode < 600
  ) {
    return res.status(error.statusCode).json({
      message: error.message,
    });
  }

  console.error(error);

  res.status(500).json({
    message: "Something went wrong.",
  });
}