import type { AircraftMap, ServerName } from '../../shared/types';

export class AircraftService {
  private aircraft: Record<ServerName, AircraftMap> = { main: {}, event: {} };
  private timestamps: Record<ServerName, number> = { main: 0, event: 0 };

  update(server: ServerName, data: unknown): void {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    this.aircraft[server] = data as AircraftMap;
    this.timestamps[server] = Date.now();
  }

  get(server: ServerName): AircraftMap { return this.aircraft[server]; }
  getTimestamp(server: ServerName): number { return this.timestamps[server]; }
}
