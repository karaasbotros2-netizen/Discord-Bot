export type ServerName = 'main' | 'event';

export interface WorldMapLocation {
  id: string;
  name: string;
  mapX: number;
  mapY: number;
  ptfsX?: number;
  ptfsY?: number;
}

export interface WorldMapConfig {
  asset?: string;
  mapType: 'none' | 'image' | 'svg';
  calibrated: boolean;
  calibrationPoints: MapCalibrationPoint[];
  localProjection?: {
    east: { x: number; y: number };
    south: { x: number; y: number };
  };
  locations: WorldMapLocation[];
  opacity: number;
}

export interface AircraftData {
  heading?: number;
  playerName?: string;
  altitude?: number;
  aircraftType?: string;
  position?: { x?: number; y?: number };
  speed?: number;
  wind?: string;
  isOnGround?: boolean;
  groundSpeed?: number;
  isEmergencyOccuring?: boolean;
}

export type AircraftMap = Record<string, AircraftData>;

export interface FlightPlan {
  robloxName?: string;
  callsign?: string;
  realcallsign?: string;
  aircraft?: string;
  flightrules?: string;
  departing?: string;
  arriving?: string;
  route?: string;
  flightlevel?: string;
}

export interface ControllerPosition {
  holder?: string;
  heldSince?: number;
  claimable?: boolean;
  airport?: string;
  position?: string;
  queue?: string[];
}

export interface ATISData {
  airport?: string;
  letter?: string;
  content?: string;
  lines?: string[];
  editor?: string;
}

export type MapObjectType = 'runway' | 'taxiway' | 'taxiway-centerline' | 'taxiway-label' | 'apron' | 'parking' | 'gate' | 'terminal' | 'hangar' | 'building' | 'road' | 'holding-point' | 'hold-short' | 'boundary' | 'navigation-marker' | 'text' | 'polygon' | 'line' | 'point';

export interface MapCalibrationPoint {
  id: string;
  mapX: number;
  mapY: number;
  ptfsX: number;
  ptfsY: number;
}

export interface MapObject {
  id: string;
  type: MapObjectType;
  name: string;
  points?: { x: number; y: number }[];
  x?: number;
  y?: number;
  width?: number;
  length?: number;
  rotation?: number;
  color?: string;
  visible: boolean;
}

export interface RunwayStatus {
  runwayId: string;
  active: boolean;
  closed: boolean;
  occupied: boolean;
  inUse: boolean;
  notes: string;
}

export interface AirportConfig {
  id: string;
  name: string;
  icao: string;
  description: string;
  mapAsset?: string;
  mapAttribution?: { label: string; url: string; license: string };
  mapType: 'none' | 'image' | 'svg';
  mapOpacity: number;
  mapVisible: boolean;
  calibrated: boolean;
  calibrationPoints: MapCalibrationPoint[];
  calibrationError?: number;
  objects: MapObject[];
  runwayStatuses: RunwayStatus[];
  originX: number;
  originY: number;
  scale: number;
  rotation: number;
  offsetX: number;
  offsetY: number;
  favorite: boolean;
  recentAt: number;
  defaultZoom: number;
  defaultPanX: number;
  defaultPanY: number;
}

export interface ATCOperationalStatus {
  [callsign: string]: 'pending' | 'taxi-clearance' | 'takeoff-clearance' | 'landing-clearance' | 'airborne' | 'landed' | 'hold';
}

export interface RadarSnapshot {
  mainAircraft: AircraftMap;
  eventAircraft: AircraftMap;
  mainFlightPlans: Record<string, FlightPlan>;
  eventFlightPlans: Record<string, FlightPlan>;
  controllers: ControllerPosition[];
  atis: Record<string, ATISData>;
  connection: 'connected' | 'connecting' | 'disconnected';
  reconnecting: boolean;
  retryCount: number;
  lastUpdate: number | null;
  error: string | null;
}
