/** An error that carries the HTTP status the global error handler should send. */
export class HttpError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'HttpError';
  }
}
