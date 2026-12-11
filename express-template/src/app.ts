import express, { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import userRoutes from './routes/user.routes';
import tournamentRoutes from './routes/tournament.routes';
import questionRoutes from './routes/question.routes';
import packetRoutes from './routes/packet.routes';
import authRoutes from './routes/auth.routes';
import { requireAuth } from './middleware/auth.middleware';
import { HttpError } from './lib/httpError';
import cors from 'cors';

const app = express();

// Behind a host's proxy, set TRUST_PROXY to the number of proxies so rate limits see the real client IP.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// cors first, so error responses (e.g. malformed JSON) still carry CORS headers.
app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:3000"
}))
// Imports carry a whole set's text, over the default 100kb limit.
app.use(/^\/api\/tournaments\/\d+\/import/, express.json({ limit: '1mb' }));
app.use(express.json());
app.use((req, res, next) => {
  res.on('finish', () => console.log(`${req.method} ${req.path} ${res.statusCode}`));
  next();
});
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tournaments', requireAuth, tournamentRoutes);
app.use('/api/questions', requireAuth, questionRoutes);
app.use('/api/packets', requireAuth, packetRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Anything a handler throws or rejects with ends up here (see lib/asyncRouter).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  // Body-parser errors (malformed JSON, body too large) carry their own 4xx status.
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Not found' });
    if (err.code === 'P2002') return res.status(409).json({ error: 'That already exists' });
    if (err.code === 'P2003') return res.status(400).json({ error: 'A referenced record does not exist' });
  }
  console.error(`${req.method} ${req.originalUrl} failed:`, err);
  res.status(500).json({ error: 'Something went wrong' });
});

export default app;
