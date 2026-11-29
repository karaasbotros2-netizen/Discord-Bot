import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';

export class SocketService {
  readonly io: Server;

  constructor(httpServer: HttpServer) {
    this.io = new Server(httpServer, { cors: { origin: true, methods: ['GET', 'POST'] } });
  }

  broadcast(event: string, data: unknown): void {
    this.io.emit(event, data);
  }
}
