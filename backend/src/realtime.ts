import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { config } from './config';

let io: Server | null = null;
const attachers: ((io: Server) => void)[] = [];

/** Modules register namespaces/handlers here (e.g. /duel, redemption status). */
export function onRealtime(fn: (io: Server) => void) {
  attachers.push(fn);
  if (io) fn(io);
}

export function realtime(): Server | null {
  return io;
}

export function attachRealtime(server: HttpServer) {
  const c = config();
  io = new Server(server, {
    path: '/socket.io',
    cors: c.CORS_ORIGINS.length ? { origin: c.CORS_ORIGINS, credentials: true } : undefined,
    serveClient: false,
  });
  for (const fn of attachers) fn(io);
  return io;
}
