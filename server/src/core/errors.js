export class AppError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export function badRequest(message, fields) {
  return new AppError(400, message, fields);
}

export function unauthorized(message = 'Authentication required') {
  return new AppError(401, message);
}

export function forbidden(message = 'You do not have permission to perform this action') {
  return new AppError(403, message);
}

export function notFound(message = 'Record not found') {
  return new AppError(404, message);
}

export function conflict(message, fields) {
  return new AppError(409, message, fields);
}

export function unprocessable(message, fields) {
  return new AppError(422, message, fields);
}
