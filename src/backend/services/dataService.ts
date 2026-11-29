import type { ATISData, ControllerPosition } from '../../shared/types';

export class ControllerService {
  private data: ControllerPosition[] = [];
  update(data: unknown): void { this.data = Array.isArray(data) ? data as ControllerPosition[] : []; }
  get(): ControllerPosition[] { return this.data; }
}

export class ATISService {
  private data: Record<string, ATISData> = {};
  update(data: unknown): void {
    if (!data) return;
    if (Array.isArray(data)) {
      const normalized: Record<string, ATISData> = {};
      for (const item of data as ATISData[]) {
        if (item.airport) normalized[item.airport.toUpperCase()] = item;
      }
      this.data = normalized;
    } else if (typeof data === 'object') {
      this.data = data as Record<string, ATISData>;
    }
  }
  get(): Record<string, ATISData> { return this.data; }
}
