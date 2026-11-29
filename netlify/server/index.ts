import { createServer } from 'node:http';
import type { Config } from '@netlify/server';
import app from './app.ts';

export const config: Config = { path: ['/api', '/api/*'] };
export default createServer(app);
