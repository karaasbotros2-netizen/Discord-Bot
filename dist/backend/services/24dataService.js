"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Data24Service = void 0;
const ws_1 = __importDefault(require("ws"));
class Data24Service {
    aircraft;
    flightPlans;
    controllers;
    atis;
    onState;
    onSnapshot;
    socket = null;
    retryCount = 0;
    reconnectTimer = null;
    disposed = false;
    lastUpdate = null;
    error = null;
    constructor(aircraft, flightPlans, controllers, atis, onState, onSnapshot) {
        this.aircraft = aircraft;
        this.flightPlans = flightPlans;
        this.controllers = controllers;
        this.atis = atis;
        this.onState = onState;
        this.onSnapshot = onSnapshot;
    }
    start() {
        this.disposed = false;
        this.connect();
    }
    connect() {
        if (this.disposed)
            return;
        this.emitState('connecting', this.retryCount > 0);
        const socket = new ws_1.default('wss://24data.ptfs.app/wss');
        this.socket = socket;
        socket.on('open', () => {
            this.retryCount = 0;
            this.error = null;
            this.emitState('connected', false);
        });
        socket.on('message', (raw) => {
            try {
                const message = JSON.parse(raw.toString());
                switch (message.t) {
                    case 'ACFT_DATA':
                        this.aircraft.update('main', message.d);
                        break;
                    case 'EVENT_ACFT_DATA':
                        this.aircraft.update('event', message.d);
                        break;
                    case 'FLIGHT_PLAN':
                        this.flightPlans.update('main', message.d);
                        break;
                    case 'EVENT_FLIGHT_PLAN':
                        this.flightPlans.update('event', message.d);
                        break;
                    case 'CONTROLLERS':
                        this.controllers.update(message.d);
                        break;
                    case 'ATIS':
                        this.atis.update(message.d);
                        break;
                    default: return;
                }
                this.lastUpdate = Date.now();
                this.error = null;
                this.emitState(this.retryCount === 0 ? 'connected' : 'connecting', false);
                this.onSnapshot();
            }
            catch (error) {
                this.error = error instanceof Error ? error.message : 'Malformed upstream event';
                this.emitState('connected', false);
            }
        });
        socket.on('error', (error) => {
            this.error = error.message;
        });
        socket.on('close', () => {
            if (this.disposed || this.socket !== socket)
                return;
            this.retryCount += 1;
            this.emitState('disconnected', true);
            const delay = Math.min(30000, 2000 * (2 ** Math.min(this.retryCount - 1, 4)));
            this.reconnectTimer = setTimeout(() => this.connect(), delay);
        });
    }
    emitState(connection, reconnecting) {
        this.onState({ connection, reconnecting, retryCount: this.retryCount, lastUpdate: this.lastUpdate, error: this.error });
    }
    stop() {
        this.disposed = true;
        if (this.reconnectTimer)
            clearTimeout(this.reconnectTimer);
        this.socket?.terminate();
    }
}
exports.Data24Service = Data24Service;
