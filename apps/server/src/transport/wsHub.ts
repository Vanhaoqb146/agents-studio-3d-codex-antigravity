import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { ServerWsMessage, StudioSnapshot } from '@agent-studio/shared';
import { ALLOWED_LOCAL_ORIGINS } from '../config.ts';

export class WsHub {
  private readonly wss: WebSocketServer;

  constructor(
    httpServer: HttpServer,
    getInitialSnapshot: () => StudioSnapshot,
    onClientCountChange?: (count: number) => void,
  ) {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws',
      verifyClient: (info: { origin?: string; req: { socket: { remoteAddress?: string } } }) => {
        const remote = info.req.socket.remoteAddress ?? '';
        const isLoopback =
          remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
        if (!isLoopback) {
          return false;
        }
        if (info.origin && !ALLOWED_LOCAL_ORIGINS.has(info.origin)) {
          return false;
        }
        return true;
      },
    });

    this.wss.on('connection', (socket) => {
      const welcome: ServerWsMessage = {
        type: 'snapshot',
        payload: getInitialSnapshot(),
      };
      socket.send(JSON.stringify(welcome));
      onClientCountChange?.(this.wss.clients.size);
      socket.on('close', () => {
        onClientCountChange?.(this.wss.clients.size);
      });
    });
  }

  broadcast(message: ServerWsMessage): void {
    const encoded = JSON.stringify(message);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  }

  close(): void {
    this.wss.close();
  }
}
