import fs from 'fs';
import path from 'path';
import type { AirportConfig, MapObject, RunwayStatus } from '../../shared/types';

const chartAttribution: NonNullable<AirportConfig['mapAttribution']> = {
  label: 'PTFS Charts by Treelon',
  url: 'https://github.com/Treelon/ptfs-charts',
  license: 'CC BY-SA 4.0',
};

function groundChart(icao: string): Pick<AirportConfig, 'mapAsset' | 'mapAttribution' | 'mapType'> {
  return {
    mapAsset: `/airport-charts/preset-${icao.toLowerCase()}-ground.svg`,
    mapAttribution: chartAttribution,
    mapType: 'svg',
  };
}

const starterAirports: AirportConfig[] = [
  { ...groundChart('IRFD'), id: 'irfd', name: 'Greater Rockford', icao: 'IRFD', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('IPPH'), id: 'ipph', name: 'Perth', icao: 'IPPH', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('ILAR'), id: 'ilar', name: 'Larnaca', icao: 'ILAR', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('ISAU'), id: 'isau', name: 'Southampton', icao: 'ISAU', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('ITKO'), id: 'itko', name: 'Tokyo', icao: 'ITKO', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('IZOL'), id: 'izol', name: 'Izolirani', icao: 'IZOL', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('IKFL'), id: 'ikfl', name: 'Keflavik', icao: 'IKFL', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('IBTH'), id: 'ibth', name: 'Saint Barthelemy', icao: 'IBTH', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
  { ...groundChart('ISKP'), id: 'iskp', name: 'Skopelos', icao: 'ISKP', description: 'Starter PTFS airport entry', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: 0, defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 },
];

export class AirportService {
  private file: string;
  private airports: AirportConfig[];

  constructor(directory = path.resolve(process.cwd(), 'data')) {
    fs.mkdirSync(directory, { recursive: true });
    this.file = path.join(directory, 'airports.json');
    this.airports = this.load();
  }

  private load(): AirportConfig[] {
    try {
      if (fs.existsSync(this.file)) {
        const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as AirportConfig[];
        if (Array.isArray(saved)) return saved;
      }
    } catch (error) {
      console.error('Failed to load airport configurations:', error);
    }
    return starterAirports.map(a => ({ ...a, objects: [], runwayStatuses: [], calibrationPoints: [] }));
  }

  private save(): void {
    fs.writeFileSync(this.file, JSON.stringify(this.airports, null, 2));
  }

  list(): AirportConfig[] { return this.airports; }

  get(id: string): AirportConfig | undefined { return this.airports.find(a => a.id === id); }

  upsert(input: AirportConfig): AirportConfig {
    const normalized: AirportConfig = {
      ...input,
      id: input.id || input.icao.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      icao: input.icao.toUpperCase(),
      objects: input.objects || [],
      calibrationPoints: input.calibrationPoints || [],
      runwayStatuses: input.runwayStatuses || [],
    };
    const index = this.airports.findIndex(a => a.id === normalized.id);
    if (index >= 0) this.airports[index] = normalized; else this.airports.push(normalized);
    this.save();
    return normalized;
  }

  markRecent(id: string): AirportConfig | undefined {
    const airport = this.get(id);
    if (!airport) return undefined;
    airport.recentAt = Date.now();
    this.save();
    return airport;
  }

  setMapAsset(id: string, assetPath: string, mapType: 'image' | 'svg'): AirportConfig | undefined {
    const airport = this.get(id);
    if (!airport) return undefined;
    airport.mapAsset = assetPath;
    airport.mapAttribution = undefined;
    airport.mapType = mapType;
    airport.calibrated = false;
    this.save();
    return airport;
  }

  removeMap(id: string): AirportConfig | undefined {
    const airport = this.get(id);
    if (!airport) return undefined;
    airport.mapAsset = undefined;
    airport.mapAttribution = undefined;
    airport.mapType = 'none';
    airport.calibrated = false;
    this.save();
    return airport;
  }
}
