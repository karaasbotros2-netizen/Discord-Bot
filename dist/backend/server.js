"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const multer_1 = __importDefault(require("multer"));
const aircraftService_1 = require("./services/aircraftService");
const flightPlanService_1 = require("./services/flightPlanService");
const dataService_1 = require("./services/dataService");
const _24dataService_1 = require("./services/24dataService");
const socketService_1 = require("./services/socketService");
const airportService_1 = require("./services/airportService");
const app = (0, express_1.default)();
const httpServer = http_1.default.createServer(app);
const socketService = new socketService_1.SocketService(httpServer);
const aircraft = new aircraftService_1.AircraftService();
const flightPlans = new flightPlanService_1.FlightPlanService();
const controllers = new dataService_1.ControllerService();
const atis = new dataService_1.ATISService();
const airportService = new airportService_1.AirportService();
const worldAssetDirectory = path_1.default.resolve(process.cwd(), 'data/world-map-assets');
fs_1.default.mkdirSync(worldAssetDirectory, { recursive: true });
const worldMapFile = path_1.default.resolve(process.cwd(), 'data/world-map.json');
const defaultWorldMap = {
    asset: undefined, mapType: 'none', calibrated: false, calibrationPoints: [], opacity: 0.9,
    locations: [],
};
function readWorldMap() {
    try {
        return fs_1.default.existsSync(worldMapFile) ? JSON.parse(fs_1.default.readFileSync(worldMapFile, 'utf8')) : defaultWorldMap;
    }
    catch {
        return defaultWorldMap;
    }
}
let connection = 'connecting';
let reconnecting = false;
let retryCount = 0;
let lastUpdate = null;
let error = null;
function snapshot() {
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
const data24 = new _24dataService_1.Data24Service(aircraft, flightPlans, controllers, atis, (state) => {
    connection = state.connection;
    reconnecting = state.reconnecting;
    retryCount = state.retryCount;
    lastUpdate = state.lastUpdate;
    error = state.error;
    socketService.broadcast('radar-state', snapshot());
}, () => socketService.broadcast('radar-state', snapshot()));
app.use(express_1.default.json({ limit: '10mb' }));
app.get('/api/radar-state', (_request, response) => response.json(snapshot()));
app.get('/api/world-map', (_request, response) => response.json(readWorldMap()));
const worldUpload = (0, multer_1.default)({
    storage: multer_1.default.diskStorage({
        destination: (_request, _file, callback) => callback(null, worldAssetDirectory),
        filename: (_request, file, callback) => callback(null, `ptfs-world-${Date.now()}-${file.originalname.replace(/[^a-z0-9.-]/gi, '-')}`),
    }),
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => callback(null, ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.mimetype)),
});
app.use('/world-map-assets', express_1.default.static(worldAssetDirectory));
app.post('/api/world-map/upload', worldUpload.single('map'), (request, response) => {
    if (!request.file)
        return response.status(400).json({ error: 'Upload a PNG, JPG, JPEG, WebP, or SVG world map' });
    const config = readWorldMap();
    config.asset = `/world-map-assets/${String(request.file.filename)}`;
    config.mapType = path_1.default.extname(request.file.originalname).toLowerCase() === '.svg' ? 'svg' : 'image';
    config.calibrated = false;
    config.calibrationPoints = [];
    delete config.localProjection;
    fs_1.default.writeFileSync(worldMapFile, JSON.stringify(config, null, 2));
    return response.json(config);
});
app.post('/api/world-map', (request, response) => {
    fs_1.default.writeFileSync(worldMapFile, JSON.stringify(request.body, null, 2));
    return response.json(request.body);
});
app.get('/api/airports', (_request, response) => response.json(airportService.list()));
app.get('/api/airports/:id', (request, response) => {
    const airport = airportService.get(request.params.id);
    if (!airport)
        return response.status(404).json({ error: 'Airport not found' });
    return response.json(airport);
});
app.post('/api/airports', (request, response) => {
    const airport = airportService.upsert(request.body);
    return response.json(airport);
});
app.post('/api/airports/:id/recent', (request, response) => {
    const airport = airportService.markRecent(String(request.params.id));
    if (!airport)
        return response.status(404).json({ error: 'Airport not found' });
    return response.json(airport);
});
const assetDirectory = path_1.default.resolve(process.cwd(), 'data/map-assets');
fs_1.default.mkdirSync(assetDirectory, { recursive: true });
const upload = (0, multer_1.default)({
    storage: multer_1.default.diskStorage({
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
app.use('/airport-assets', express_1.default.static(assetDirectory));
app.post('/api/airports/:id/map', upload.single('map'), (request, response) => {
    if (!request.file)
        return response.status(400).json({ error: 'Upload a PNG, JPG, WebP, or SVG map asset' });
    const extension = path_1.default.extname(request.file.originalname).toLowerCase();
    const mapType = extension === '.svg' ? 'svg' : 'image';
    const airport = airportService.setMapAsset(String(request.params.id), `/airport-assets/${String(request.file.filename)}`, mapType);
    if (!airport)
        return response.status(404).json({ error: 'Airport not found' });
    return response.json(airport);
});
app.delete('/api/airports/:id/map', (request, response) => {
    const airport = airportService.removeMap(String(request.params.id));
    if (!airport)
        return response.status(404).json({ error: 'Airport not found' });
    return response.json(airport);
});
const frontendPath = path_1.default.resolve(process.cwd(), 'dist/frontend');
app.use(express_1.default.static(frontendPath));
app.use((_request, response) => response.sendFile(path_1.default.join(frontendPath, 'index.html')));
socketService.io.on('connection', (client) => {
    client.emit('radar-state', snapshot());
});
const port = Number(process.env.PORT || 3001);
httpServer.listen(port, '0.0.0.0', () => {
    console.log(`PTFS radar server listening on http://localhost:${port}`);
});
data24.start();
function shutdown() {
    data24.stop();
    socketService.io.close();
    httpServer.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
