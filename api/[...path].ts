import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../server.js';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url && !req.url.startsWith('/api')) {
    req.url = req.url === '/' ? '/api' : `/api${req.url}`;
  }
  return app(req as any, res as any);
}
