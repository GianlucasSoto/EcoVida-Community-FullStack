export class AppError extends Error {
  constructor(status, message, code = "REQUEST_ERROR", details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const asyncHandler = (handler) => (request, response, next) =>
  Promise.resolve(handler(request, response, next)).catch(next);

export const notFound = (request, response, next) => {
  next(new AppError(404, "Ruta no encontrada.", "NOT_FOUND"));
};

export const errorHandler = (error, request, response, next) => {
  if (response.headersSent) return next(error);

  let status = error.status || 500;
  let message = error.message || "Ocurrió un error inesperado.";
  let code = error.code || "INTERNAL_ERROR";

  if (error.code === "ER_DUP_ENTRY") {
    status = 409;
    code = "DUPLICATE_VALUE";
    message = "Ese valor ya está registrado.";
  }

  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    status = 400;
    code = "INVALID_REFERENCE";
    message = "Uno de los datos relacionados no existe.";
  }

  if (status >= 500) {
    console.error(`[${new Date().toISOString()}]`, error);
    status = 500;
    code = "INTERNAL_ERROR";
    message = "Ocurrió un error inesperado.";
  }

  response.status(status).json({
    error: {
      code,
      message,
      ...(error.details ? { details: error.details } : {}),
    },
  });
};

