"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AircraftService = void 0;
class AircraftService {
    aircraft = { main: {}, event: {} };
    timestamps = { main: 0, event: 0 };
    update(server, data) {
        if (!data || typeof data !== 'object' || Array.isArray(data))
            return;
        this.aircraft[server] = data;
        this.timestamps[server] = Date.now();
    }
    get(server) { return this.aircraft[server]; }
    getTimestamp(server) { return this.timestamps[server]; }
}
exports.AircraftService = AircraftService;
