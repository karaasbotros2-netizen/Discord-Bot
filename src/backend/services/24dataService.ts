import WebSocket from 'ws';
import { AircraftService } from './aircraftService';
import { FlightPlanService } from './flightPlanService';
import { ATISService, ControllerService } from './dataService';

export type ConnectionListener = (state: {
  connection: 'connected' | 'connecting' | 'disconnected';
  reconnecting: boolean;
  retryCount: number;
  lastUpdate: number | null;
  error: string | null;
}) => void;

export class Data24Service {
  private socket: WebSocket | null = null;
  private retryCount = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private disposed = false;
  private lastUpdate: number | null = null;
  private error: string | null = null;

  constructor(
    readonly aircraft: AircraftService,
    readonly flightPlans: FlightPlanService,
    readonly controllers: ControllerService,
    readonly atis: ATISService,
    private onState: ConnectionListener,
    private onSnapshot: () => void,
  ) {}

  start(): void {
    this.disposed = false;
    this.connect();
  }

  private connect(): void {
    if (this.disposed) return;
    this.emitState('connecting', this.retryCount > 0);

    const socket = new WebSocket('wss://24data.ptfs.app/wss');
    this.socket = socket;

    socket.on('open', () => {
      this.retryCount = 0;
      this.error = null;
      this.emitState('connected', false);
    });

    socket.on('message', (raw) => {
      try {
        const message = JSON.parse(raw.toString()) as { t?: string; d?: unknown };
        switch (message.t) {
          case 'ACFT_DATA': this.aircraft.update('main', message.d); break;
          case 'EVENT_ACFT_DATA': this.aircraft.update('event', message.d); break;
          case 'FLIGHT_PLAN': this.flightPlans.update('main', message.d); break;
          case 'EVENT_FLIGHT_PLAN': this.flightPlans.update('event', message.d); break;
          case 'CONTROLLERS': this.controllers.update(message.d); break;
          case 'ATIS': this.atis.update(message.d); break;
          default: return;
        }
        this.lastUpdate = Date.now();
        this.error = null;
        this.emitState(this.retryCount === 0 ? 'connected' : 'connecting', false);
        this.onSnapshot();
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Malformed upstream event';
        this.emitState('connected', false);
      }
    });

    socket.on('error', (error) => {
      this.error = error.message;
    });

    socket.on('close', () => {
      if (this.disposed || this.socket !== socket) return;
      this.retryCount += 1;
      this.emitState('disconnected', true);
      const delay = Math.min(30000, 2000 * (2 ** Math.min(this.retryCount - 1, 4)));
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    });
  }

  private emitState(connection: 'connected' | 'connecting' | 'disconnected', reconnecting: boolean): void {
    this.onState({ connection, reconnecting, retryCount: this.retryCount, lastUpdate: this.lastUpdate, error: this.error });
  }

  stop(): void {
    this.disposed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.socket?.terminate();
  }
}
