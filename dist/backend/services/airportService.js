"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AirportService = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const chartAttribution = {
    label: 'PTFS Charts by Treelon',
    url: 'https://github.com/Treelon/ptfs-charts',
    license: 'CC BY-SA 4.0',
};
function groundChart(icao) {
    return {
        mapAsset: `/airport-charts/preset-${icao.toLowerCase()}-ground.svg`,
        mapAttribution: chartAttribution,
        mapType: 'svg',
    };
}
const starterAirports = [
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
class AirportService {
    file;
    airports;
    constructor(directory = path_1.default.resolve(process.cwd(), 'data')) {
        fs_1.default.mkdirSync(directory, { recursive: true });
        this.file = path_1.default.join(directory, 'airports.json');
        this.airports = this.load();
    }
    load() {
        try {
            if (fs_1.default.existsSync(this.file)) {
                const saved = JSON.parse(fs_1.default.readFileSync(this.file, 'utf8'));
                if (Array.isArray(saved))
                    return saved;
            }
        }
        catch (error) {
            console.error('Failed to load airport configurations:', error);
        }
        return starterAirports.map(a => ({ ...a, objects: [], runwayStatuses: [], calibrationPoints: [] }));
    }
    save() {
        fs_1.default.writeFileSync(this.file, JSON.stringify(this.airports, null, 2));
    }
    list() { return this.airports; }
    get(id) { return this.airports.find(a => a.id === id); }
    upsert(input) {
        const normalized = {
            ...input,
            id: input.id || input.icao.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            icao: input.icao.toUpperCase(),
            objects: input.objects || [],
            calibrationPoints: input.calibrationPoints || [],
            runwayStatuses: input.runwayStatuses || [],
        };
        const index = this.airports.findIndex(a => a.id === normalized.id);
        if (index >= 0)
            this.airports[index] = normalized;
        else
            this.airports.push(normalized);
        this.save();
        return normalized;
    }
    markRecent(id) {
        const airport = this.get(id);
        if (!airport)
            return undefined;
        airport.recentAt = Date.now();
        this.save();
        return airport;
    }
    setMapAsset(id, assetPath, mapType) {
        const airport = this.get(id);
        if (!airport)
            return undefined;
        airport.mapAsset = assetPath;
        airport.mapAttribution = undefined;
        airport.mapType = mapType;
        airport.calibrated = false;
        this.save();
        return airport;
    }
    removeMap(id) {
        const airport = this.get(id);
        if (!airport)
            return undefined;
        airport.mapAsset = undefined;
        airport.mapAttribution = undefined;
        airport.mapType = 'none';
        airport.calibrated = false;
        this.save();
        return airport;
    }
}
exports.AirportService = AirportService;
