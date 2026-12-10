import { NextFunction, Request, Response, Router } from 'express';

/**
 * Express 4 doesn't catch rejected promises from async handlers: the request hangs and
 * the rejection goes unhandled. Handlers registered on this router pass any thrown or
 * rejected error to next(), so the global error handler in app.ts answers instead.
 */
const wrap = (handler: unknown) => {
  // Error-handling middleware (4 args) and non-functions are left alone.
  if (typeof handler !== 'function' || handler.length >= 4) return handler;
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = handler(req, res, next);
      if (result && typeof result.then === 'function') result.catch(next);
    } catch (err) {
      next(err);
    }
  };
};

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'all', 'use'] as const;

export const asyncRouter = (): Router => {
  const router = Router();
  for (const method of METHODS) {
    const original = (router[method] as Function).bind(router);
    (router as any)[method] = (...args: unknown[]) => original(...args.flat().map(wrap));
  }
  return router;
};
