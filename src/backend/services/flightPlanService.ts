import type { FlightPlan, ServerName } from '../../shared/types';

export class FlightPlanService {
  private plans: Record<ServerName, Record<string, FlightPlan>> = { main: {}, event: {} };

  update(server: ServerName, data: unknown): void {
    if (!data) return;
    const normalized: Record<string, FlightPlan> = {};
    if (Array.isArray(data)) {
      for (const plan of data as FlightPlan[]) {
        const key = plan.callsign || plan.realcallsign;
        if (key) normalized[String(key).toUpperCase()] = plan;
      }
    } else if (typeof data === 'object') {
      for (const [key, plan] of Object.entries(data as Record<string, FlightPlan>)) {
        normalized[key.toUpperCase()] = plan;
      }
    }
    this.plans[server] = normalized;
  }

  get(server: ServerName): Record<string, FlightPlan> { return this.plans[server]; }
}
