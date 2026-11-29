"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SocketService = void 0;
const socket_io_1 = require("socket.io");
class SocketService {
    io;
    constructor(httpServer) {
        this.io = new socket_io_1.Server(httpServer, { cors: { origin: true, methods: ['GET', 'POST'] } });
    }
    broadcast(event, data) {
        this.io.emit(event, data);
    }
}
exports.SocketService = SocketService;
