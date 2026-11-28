import { createServer, type Server } from 'node:http';
import { createApp } from './app.js';
import { prisma } from './db/client.js';
import { closeRateLimitPool } from './http/middleware/rate-limit.js';
import { stopQueue } from './jobs/queue.js';
import { logger } from './lib/logger.js';
import { attachSockets } from './sockets/index.js';

export interface RunningServer {
  server: Server;
  port: number;
  close(): Promise<void>;
}

/** Starts the HTTP API and Socket.IO. Shared by the normal server and the Neon Function adapter. */
export function startHttpServer(port: number, host?: string): Promise<RunningServer> {
  const app = createApp();
  const server = createServer(app);
  // Bound slow clients (slowloris) and idle keep-alive connections.
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 65_000;
  const io = attachSockets(server);

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      logger.info({ port: actualPort }, 'api listening');
      resolve({
        server,
        port: actualPort,
        async close() {
          await new Promise<void>((r) => io.close(() => r()));
          await new Promise<void>((r) => server.close(() => r()));
          await Promise.allSettled([stopQueue(), closeRateLimitPool(), prisma.$disconnect()]);
        },
      });
    });
  });
}
