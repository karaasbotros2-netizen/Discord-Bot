import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { AircraftService } from './services/aircraftService';
import { FlightPlanService } from './services/flightPlanService';
import { ATISService, ControllerService } from './services/dataService';
import { Data24Service } from './services/24dataService';
import { SocketService } from './services/socketService';
import type { AirportConfig, RadarSnapshot } from '../shared/types';
import { AirportService } from './services/airportService';

const app = express();
const httpServer = http.createServer(app);
const socketService = new SocketService(httpServer);
const aircraft = new AircraftService();
const flightPlans = new FlightPlanService();
const controllers = new ControllerService();
const atis = new ATISService();
const airportService = new AirportService();

const worldAssetDirectory = path.resolve(process.cwd(), 'data/world-map-assets');
fs.mkdirSync(worldAssetDirectory, { recursive: true });
const worldMapFile = path.resolve(process.cwd(), 'data/world-map.json');
const defaultWorldMap = {
  asset: undefined, mapType: 'none', calibrated: false, calibrationPoints: [], opacity: 0.9,
  locations: [],
};
function readWorldMap(): any {
  try { return fs.existsSync(worldMapFile) ? JSON.parse(fs.readFileSync(worldMapFile, 'utf8')) : defaultWorldMap; }
  catch { return defaultWorldMap; }
}

let connection: RadarSnapshot['connection'] = 'connecting';
let reconnecting = false;
let retryCount = 0;
let lastUpdate: number | null = null;
let error: string | null = null;

function snapshot(): RadarSnapshot {
  return {
    mainAircraft: aircraft.get('main'),
    eventAircraft: aircraft.get('event'),
    mainFlightPlans: flightPlans.get('main'),
    eventFlightPlans: flightPlans.get('event'),
    controllers: controllers.get(),
    atis: atis.get(),
    connection,
    reconnecting,
    retryCount,
    lastUpdate,
    error,
  };
}

const data24 = new Data24Service(
  aircraft,
  flightPlans,
  controllers,
  atis,
  (state) => {
    connection = state.connection;
    reconnecting = state.reconnecting;
    retryCount = state.retryCount;
    lastUpdate = state.lastUpdate;
    error = state.error;
    socketService.broadcast('radar-state', snapshot());
  },
  () => socketService.broadcast('radar-state', snapshot()),
);

app.use(express.json({ limit: '10mb' }));
app.get('/api/radar-state', (_request, response) => response.json(snapshot()));
app.get('/api/world-map', (_request, response) => response.json(readWorldMap()));

const worldUpload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, callback) => callback(null, worldAssetDirectory),
    filename: (_request, file, callback) => callback(null, `ptfs-world-${Date.now()}-${file.originalname.replace(/[^a-z0-9.-]/gi, '-')}`),
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => callback(null, ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.mimetype)),
});
app.use('/world-map-assets', express.static(worldAssetDirectory));
app.post('/api/world-map/upload', worldUpload.single('map'), (request, response) => {
  if (!request.file) return response.status(400).json({ error: 'Upload a PNG, JPG, JPEG, WebP, or SVG world map' });
  const config = readWorldMap();
  config.asset = `/world-map-assets/${String(request.file.filename)}`;
  config.mapType = path.extname(request.file.originalname).toLowerCase() === '.svg' ? 'svg' : 'image';
  config.calibrated = false;
  config.calibrationPoints = [];
  delete config.localProjection;
  fs.writeFileSync(worldMapFile, JSON.stringify(config, null, 2));
  return response.json(config);
});
app.post('/api/world-map', (request, response) => {
  fs.writeFileSync(worldMapFile, JSON.stringify(request.body, null, 2));
  return response.json(request.body);
});
app.get('/api/airports', (_request, response) => response.json(airportService.list()));
app.get('/api/airports/:id', (request, response) => {
  const airport = airportService.get(request.params.id);
  if (!airport) return response.status(404).json({ error: 'Airport not found' });
  return response.json(airport);
});
app.post('/api/airports', (request, response) => {
  const airport = airportService.upsert(request.body as AirportConfig);
  return response.json(airport);
});
app.post('/api/airports/:id/recent', (request, response) => {
  const airport = airportService.markRecent(String(request.params.id));
  if (!airport) return response.status(404).json({ error: 'Airport not found' });
  return response.json(airport);
});

const assetDirectory = path.resolve(process.cwd(), 'data/map-assets');
fs.mkdirSync(assetDirectory, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, callback) => callback(null, assetDirectory),
    filename: (request, file, callback) => {
      const safeName = file.originalname.replace(/[^a-z0-9.-]/gi, '-');
      callback(null, `${request.params.id}-${Date.now()}-${safeName}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    callback(null, allowed.includes(file.mimetype));
  },
});
app.use('/airport-assets', express.static(assetDirectory));
app.post('/api/airports/:id/map', upload.single('map'), (request, response) => {
  if (!request.file) return response.status(400).json({ error: 'Upload a PNG, JPG, WebP, or SVG map asset' });
  const extension = path.extname(request.file.originalname).toLowerCase();
  const mapType = extension === '.svg' ? 'svg' : 'image';
  const airport = airportService.setMapAsset(String(request.params.id), `/airport-assets/${String(request.file.filename)}`, mapType);
  if (!airport) return response.status(404).json({ error: 'Airport not found' });
  return response.json(airport);
});
app.delete('/api/airports/:id/map', (request, response) => {
  const airport = airportService.removeMap(String(request.params.id));
  if (!airport) return response.status(404).json({ error: 'Airport not found' });
  return response.json(airport);
});

const frontendPath = path.resolve(process.cwd(), 'dist/frontend');
app.use(express.static(frontendPath));
app.use((_request, response) => response.sendFile(path.join(frontendPath, 'index.html')));

socketService.io.on('connection', (client) => {
  client.emit('radar-state', snapshot());
});

const port = Number(process.env.PORT || 3001);
httpServer.listen(port, '0.0.0.0', () => {
  console.log(`PTFS radar server listening on http://localhost:${port}`);
});

data24.start();

function shutdown(): void {
  data24.stop();
  socketService.io.close();
  httpServer.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
