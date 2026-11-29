"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FlightPlanService = void 0;
class FlightPlanService {
    plans = { main: {}, event: {} };
    update(server, data) {
        if (!data)
            return;
        const normalized = {};
        if (Array.isArray(data)) {
            for (const plan of data) {
                const key = plan.callsign || plan.realcallsign;
                if (key)
                    normalized[String(key).toUpperCase()] = plan;
            }
        }
        else if (typeof data === 'object') {
            for (const [key, plan] of Object.entries(data)) {
                normalized[key.toUpperCase()] = plan;
            }
        }
        this.plans[server] = normalized;
    }
    get(server) { return this.plans[server]; }
}
exports.FlightPlanService = FlightPlanService;
