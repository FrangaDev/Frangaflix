// @ts-check
import { handle } from 'hono/cloudflare-pages';
import app from '../../src/server/index.js';

export const onRequest = handle(app);
