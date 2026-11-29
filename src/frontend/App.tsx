import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Crosshair, Expand, LocateFixed, Minus, Plus, RotateCcw, Settings } from 'lucide-react';
import RadarCanvas from './components/RadarCanvas';
import AirportWorkspace, { type ViewMode } from './components/AirportWorkspace';
import type { MapCalibrationPoint, RadarSnapshot, ServerName, WorldMapConfig } from '../shared/types';
import { defaultCalibration, ptfsToRadar, type RadarCalibration } from './utils/coordinates';
import { fitPtfsToMap, ptfsToMap } from './utils/airportCalibration';

interface Preferences {
  zoomSensitivity: number;
  showLabels: boolean;
  showAltitude: boolean;
  showSpeed: boolean;
  showRings: boolean;
  ringDistances: number[];
  mapVisible: boolean;
  mapOpacity: number;
  labelSize: number;
  calibration: RadarCalibration;
}

const defaultPreferences: Preferences = {
  zoomSensitivity: 1,
  showLabels: true,
  showAltitude: true,
  showSpeed: true,
  showRings: true,
  ringDistances: [5, 10, 20, 50],
  mapVisible: true,
  mapOpacity: 0.78,
  labelSize: 11,
  calibration: defaultCalibration,
};

type DataPanel = 'controllers' | 'atis' | null;

function getPreferences(): Preferences {
  try {
    const stored = JSON.parse(localStorage.getItem('ptfs-radar-settings') || '{}');
    const preferences = { ...defaultPreferences, ...stored };
    if (stored.mapOpacity === 0.22) preferences.mapOpacity = defaultPreferences.mapOpacity;
    return preferences;
  }
  catch { return defaultPreferences; }
}

export default function App() {
  const [snapshot, setSnapshot] = useState<RadarSnapshot | null>(null);
  const [server, setServer] = useState<ServerName>('main');
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dataPanel, setDataPanel] = useState<DataPanel>(null);
  const [preferences, setPreferences] = useState<Preferences>(getPreferences);
  const [utc, setUtc] = useState(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>('radar');
  const [worldMap, setWorldMap] = useState<WorldMapConfig | null>(null);
  const [worldCalibrating, setWorldCalibrating] = useState(false);
  const [pendingWorldPoint, setPendingWorldPoint] = useState<{ mapX: number; mapY: number } | null>(null);
  const [worldPtfsX, setWorldPtfsX] = useState('');
  const [worldPtfsY, setWorldPtfsY] = useState('');

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] });
    socket.on('radar-state', setSnapshot);
    const clock = window.setInterval(() => setUtc(new Date()), 1000);
    return () => { socket.close(); window.clearInterval(clock); };
  }, []);

  useEffect(() => {
    localStorage.setItem('ptfs-radar-settings', JSON.stringify(preferences));
  }, [preferences]);

  useEffect(() => {
    fetch('/api/world-map').then(response => response.json()).then((config: WorldMapConfig) => setWorldMap(config)).catch(() => setWorldMap(null));
  }, []);

  async function uploadWorldMap(file: File) {
    const form = new FormData();
    form.append('map', file);
    const response = await fetch('/api/world-map/upload', { method: 'POST', body: form });
    if (!response.ok) return;
    setWorldMap(await response.json());
  }

  async function saveWorldMap(next: WorldMapConfig) {
    const response = await fetch('/api/world-map', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!response.ok) return;
    setWorldMap(await response.json());
  }

  async function addWorldCalibrationPoint() {
    if (!worldMap || !pendingWorldPoint) return;
    const ptfsX = Number(worldPtfsX);
    const ptfsY = Number(worldPtfsY);
    if (!Number.isFinite(ptfsX) || !Number.isFinite(ptfsY)) return;
    const point: MapCalibrationPoint = {
      id: crypto.randomUUID(),
      mapX: pendingWorldPoint.mapX,
      mapY: pendingWorldPoint.mapY,
      ptfsX,
      ptfsY,
    };
    const calibrationPoints = [...worldMap.calibrationPoints, point];
    await saveWorldMap({
      ...worldMap,
      calibrationPoints,
      localProjection: undefined,
      calibrated: calibrationPoints.length >= 3,
    });
    setPendingWorldPoint(null);
    setWorldPtfsX('');
    setWorldPtfsY('');
  }

  const aircraft = server === 'main' ? snapshot?.mainAircraft || {} : snapshot?.eventAircraft || {};
  const flightPlans = server === 'main' ? snapshot?.mainFlightPlans || {} : snapshot?.eventFlightPlans || {};
  const controllers = snapshot?.controllers || [];
  const atisEntries = Object.values(snapshot?.atis || {});
  const selectedAircraft = selected ? aircraft[selected] : undefined;
  const selectedPlan = selected ? flightPlans[selected.toUpperCase()] : undefined;

  function centerSelected() {
    if (!selected || !selectedAircraft?.position) return;
    const x = Number(selectedAircraft.position.x); const y = Number(selectedAircraft.position.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const radar = document.querySelector('.radar-canvas')?.getBoundingClientRect();
    if (!radar) return;
    const worldTransform = worldMap?.calibrationPoints?.length ? fitPtfsToMap(worldMap.calibrationPoints) : null;
    if (worldMap?.asset && worldTransform && worldMap.calibrated) {
      const image = new Image();
      image.onload = () => {
        const baseScale = Math.min(radar.width / image.naturalWidth, radar.height / image.naturalHeight);
        const mapPoint = ptfsToMap(x, y, worldTransform);
        const drawWidth = image.naturalWidth * baseScale * zoom;
        const drawHeight = image.naturalHeight * baseScale * zoom;
        const pointX = radar.width / 2 - drawWidth / 2 + mapPoint.x * baseScale * zoom;
        const pointY = radar.height / 2 - drawHeight / 2 + mapPoint.y * baseScale * zoom;
        setPan({ x: radar.width / 2 - pointX, y: radar.height / 2 - pointY });
      };
      image.src = worldMap.asset;
      return;
    }
    const target = ptfsToRadar(x, y, radar.width / 2, radar.height / 2, zoom, 0, 0, preferences.calibration);
    setPan({ x: radar.width / 2 - target.x, y: radar.height / 2 - target.y });
  }

  function resetView() { setZoom(1); setPan({ x: 0, y: 0 }); }

  async function fullscreen() {
    const radar = document.querySelector('.radar-stage');
    if (!radar) return;
    if (document.fullscreenElement) await document.exitFullscreen(); else await radar.requestFullscreen();
  }

  const connection = snapshot?.connection || 'connecting';
  const dataStale = connection !== 'connected'
    || !snapshot?.lastUpdate
    || utc.getTime() - snapshot.lastUpdate > 10_000;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block"><span className="brand-mark">PTFS</span><strong>ATC24 RADAR</strong></div>
        <nav className="view-switch"><button className={viewMode === 'airport' ? 'active' : ''} onClick={() => setViewMode('airport')}>GROUND</button><button className={viewMode === 'tower' ? 'active' : ''} onClick={() => setViewMode('tower')}>TOWER</button><button className={viewMode === 'radar' ? 'active' : ''} onClick={() => setViewMode('radar')}>RADAR</button><button className={viewMode === 'combined' ? 'active' : ''} onClick={() => setViewMode('combined')}>COMBINED</button></nav>
        <div className={`connection connection-${connection}`}><span className="status-dot" />{connection.toUpperCase()}<small>{snapshot?.lastUpdate ? `LAST ${new Date(snapshot.lastUpdate).toLocaleTimeString('en-GB')}` : 'NO UPSTREAM DATA'}</small></div>
        <div className="server-switch" aria-label="Server selector"><button className={server === 'main' ? 'active' : ''} onClick={() => setServer('main')}>MAIN</button><button className={server === 'event' ? 'active' : ''} onClick={() => setServer('event')}>EVENT</button></div>
        <div className="data-actions">
          <button className={dataPanel === 'controllers' ? 'active' : ''} aria-expanded={dataPanel === 'controllers'} onClick={() => setDataPanel(current => current === 'controllers' ? null : 'controllers')}>CONTROLLERS <b>{controllers.length}</b></button>
          <button className={dataPanel === 'atis' ? 'active' : ''} aria-expanded={dataPanel === 'atis'} onClick={() => setDataPanel(current => current === 'atis' ? null : 'atis')}>ATIS</button>
        </div>
        <div className="top-stat"><b>{Object.keys(aircraft).length}</b><span>AIRCRAFT</span></div>
        <label className="world-map-upload" title="Upload PTFS world map"><input type="file" accept=".png,.jpg,.jpeg,.webp,.svg" onChange={e => e.target.files?.[0] && uploadWorldMap(e.target.files[0])} />WORLD MAP</label>
        <button className={`world-map-calibrate ${worldCalibrating ? 'active' : ''}`} onClick={() => {
          setWorldCalibrating(value => !value);
          setPendingWorldPoint(null);
        }}>CALIBRATE MAP</button>
        <div className="utc"><span>UTC</span>{utc.toISOString().slice(11, 19)}Z</div>
        <button className="icon-button" title="Settings" onClick={() => setSettingsOpen(true)}><Settings size={18} /></button>
      </header>

      <main className="main-layout">
        <section className="radar-stage">
          {viewMode === 'airport' || viewMode === 'tower' || viewMode === 'combined' ? <AirportWorkspace
            aircraft={aircraft} flightPlans={flightPlans} selected={selected} onSelect={setSelected} viewMode={viewMode}
            radarProps={{
              aircraft, selected, onSelect: setSelected, zoom, zoomSensitivity: preferences.zoomSensitivity, pan, onPan: setPan, onZoom: setZoom,
              showLabels: preferences.showLabels, showAltitude: preferences.showAltitude, showSpeed: preferences.showSpeed,
              showRings: preferences.showRings, ringDistances: preferences.ringDistances,
              calibration: preferences.calibration, labelSize: preferences.labelSize, mapVisible: preferences.mapVisible, mapOpacity: preferences.mapOpacity,
              worldMapAsset: worldMap?.asset,
              worldCalibrationPoints: worldMap?.calibrationPoints,
              worldMapLocalProjection: worldMap?.localProjection,
              worldCalibrationMode: worldCalibrating,
              onWorldCalibrationClick: (mapX, mapY) => {
                setPendingWorldPoint({ mapX, mapY });
                setWorldPtfsX('');
                setWorldPtfsY('');
              },
            }}
          /> : (
          <>
          <RadarCanvas
            aircraft={aircraft} selected={selected} onSelect={(callsign) => setSelected(callsign)}
            zoom={zoom} zoomSensitivity={preferences.zoomSensitivity} pan={pan} onPan={setPan} onZoom={setZoom}
            showLabels={preferences.showLabels} showAltitude={preferences.showAltitude} showSpeed={preferences.showSpeed}
            showRings={preferences.showRings} ringDistances={preferences.ringDistances}
            calibration={preferences.calibration} labelSize={preferences.labelSize} mapVisible={preferences.mapVisible} mapOpacity={preferences.mapOpacity}
            worldMapAsset={worldMap?.asset}
            worldCalibrationPoints={worldMap?.calibrationPoints}
            worldMapLocalProjection={worldMap?.localProjection}
            worldCalibrationMode={worldCalibrating}
            onWorldCalibrationClick={(mapX, mapY) => {
              setPendingWorldPoint({ mapX, mapY });
              setWorldPtfsX('');
              setWorldPtfsY('');
            }}
          />
          <div className="radar-toolbar">
            <button title="Zoom in" onClick={() => setZoom(z => Math.min(8, z * 1.2))}><Plus size={16} /></button>
            <button title="Zoom out" onClick={() => setZoom(z => Math.max(0.25, z / 1.2))}><Minus size={16} /></button>
            <button title="Center selected aircraft" onClick={centerSelected}><LocateFixed size={16} /></button>
            <button title="Reset view" onClick={resetView}><RotateCcw size={16} /></button>
            <button title="Fullscreen" onClick={fullscreen}><Expand size={16} /></button>
          </div>
          <div className="scale-bar"><span>{Math.round(10 * preferences.calibration.pixelsPerNm * zoom)} px</span><div /><b>10 NM</b></div>
          <a
            className="map-data-credit"
            href="https://github.com/awdev1/ptfs-navdata"
            target="_blank"
            rel="noreferrer"
            title="Airport position references; initial alignment against the supplied illustrative map"
          >
            AIRPORT DATA: PTFS-NAVDATA · CC BY-NC 4.0
          </a>
          {Object.keys(aircraft).length === 0 && (
            <div className="empty-radar">{connection === 'disconnected' ? 'UPSTREAM DISCONNECTED' : 'WAITING FOR LIVE AIRCRAFT DATA'}<small>{snapshot?.error || 'No aircraft received from 24data'}</small></div>
          )}

          {selectedAircraft && (
            <aside className="aircraft-details">
              <button className="deselect" onClick={() => setSelected(null)}>×</button>
              <div className="callsign-row"><b>{selected}</b><span className={selectedAircraft.isEmergencyOccuring ? 'emergency' : ''}>{selectedAircraft.isEmergencyOccuring ? 'EMERGENCY' : selectedAircraft.isOnGround ? 'GROUND' : 'AIRBORNE'}</span></div>
              <div className="detail-grid">
                <span>PILOT<b>{selectedAircraft.playerName || 'Unknown'}</b></span><span>TYPE<b>{selectedAircraft.aircraftType || 'Unknown'}</b></span>
                <span>ALTITUDE<b>{selectedAircraft.altitude ?? '---'} ft</b></span><span>HEADING<b>{selectedAircraft.heading ?? '---'}°</b></span>
                <span>SPEED<b>{selectedAircraft.speed ?? '---'} kt</b></span><span>GROUND<b>{selectedAircraft.groundSpeed ?? '---'} kt</b></span>
                <span>WIND<b>{selectedAircraft.wind || '---'}</b></span><span>SERVER<b>{server.toUpperCase()}</b></span>
              </div>
              <div className="position-line">X {selectedAircraft.position?.x ?? '---'} / Y {selectedAircraft.position?.y ?? '---'}</div>
              <div className="position-line">LAST UPDATE {snapshot?.lastUpdate ? new Date(snapshot.lastUpdate).toLocaleTimeString('en-GB') + 'Z' : '---'}</div>
              <div className="flight-plan"><b>FLIGHT PLAN</b>{selectedPlan ? <div><span>{selectedPlan.departing || '---'} → {selectedPlan.arriving || '---'}</span><span>{selectedPlan.flightrules || '---'} / FL{selectedPlan.flightlevel || '---'} / {selectedPlan.aircraft || '---'}</span><code>{selectedPlan.route || 'N/A'}</code></div> : <span>No flight plan filed.</span>}</div>
            </aside>
          )}
          </>
          )}
          {dataStale && <div className="radar-stale-overlay" role="status" aria-live="polite">
            <span className="stale-spinner" aria-hidden="true" />
            <span className="stale-message">Try to get latest aircraft data. Please wait.</span>
          </div>}
        </section>
      </main>

      {dataPanel && <section className="data-popover" role="dialog" aria-label={dataPanel === 'controllers' ? 'Controllers' : 'ATIS'}>
        <header><b>{dataPanel === 'controllers' ? 'CONTROLLERS' : 'ATIS'}</b><button aria-label="Close panel" onClick={() => setDataPanel(null)}>×</button></header>
        {dataPanel === 'controllers' ? <ControllerPanel controllers={controllers} /> : <AtisPanel entries={atisEntries} />}
      </section>}

      {worldCalibrating && worldMap && (
        <div className="world-calibration-panel">
          <header>
            <b>WORLD MAP CALIBRATION</b>
            <span>{worldMap.calibrationPoints.length}/3 minimum</span>
            <button onClick={() => setWorldCalibrating(false)}>×</button>
          </header>
          {pendingWorldPoint ? (
            <div className="pending-world-point">
              <span>Map pixel {pendingWorldPoint.mapX}, {pendingWorldPoint.mapY}</span>
              <label>PTFS X<input type="number" value={worldPtfsX} onChange={e => setWorldPtfsX(e.target.value)} /></label>
              <label>PTFS Y<input type="number" value={worldPtfsY} onChange={e => setWorldPtfsY(e.target.value)} /></label>
              {selectedAircraft?.position && (
                <button
                  className="use-selected-aircraft"
                  onClick={() => {
                    setWorldPtfsX(String(selectedAircraft.position?.x ?? ''));
                    setWorldPtfsY(String(selectedAircraft.position?.y ?? ''));
                  }}
                >
                  USE SELECTED {selected} POSITION
                </button>
              )}
              <button onClick={addWorldCalibrationPoint} disabled={worldPtfsX === '' || worldPtfsY === ''}>ADD POINT</button>
            </div>
          ) : (
            <div className="world-calibration-hint">Click a known landmark on the map, then enter its live PTFS X/Y coordinates.</div>
          )}
          <div className="world-calibration-list">
            {worldMap.calibrationPoints.map((point, index) => (
              <div key={point.id}>
                <b>{index + 1}</b>
                <span>{point.mapX}, {point.mapY}</span>
                <span>{point.ptfsX}, {point.ptfsY}</span>
              </div>
            ))}
          </div>
          <button className="reset-world-calibration" onClick={() => saveWorldMap({ ...worldMap, calibrated: false, calibrationPoints: [] })}>RESET POINTS</button>
        </div>
      )}

      {settingsOpen && <SettingsPanel preferences={preferences} setPreferences={setPreferences} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

function ControllerPanel({ controllers }: { controllers: RadarSnapshot['controllers'] }) {
  return <div className="panel-content controller-list">{controllers.length ? controllers.map((controller, index) => <article key={`${controller.airport}-${controller.position}-${index}`} className={controller.holder ? 'occupied' : 'available'}><div><b>{controller.airport || 'AREA'} / {controller.position || '---'}</b><span>{controller.holder ? 'OCCUPIED' : 'AVAILABLE'}</span></div><strong>{controller.holder || 'Unoccupied'}{controller.holder && controller.heldSince ? ` · ${Math.floor((Date.now() - controller.heldSince) / 60000)}m` : ''}</strong>{controller.queue?.length ? <div className="queue">QUEUE {controller.queue.length}: {controller.queue.join(', ')}</div> : controller.claimable ? <div className="claimable">CLAIMABLE</div> : null}</article>) : <div className="empty-panel">No controller positions received.</div>}</div>;
}

function AtisPanel({ entries }: { entries: RadarSnapshot['atis'][string][] }) {
  const [airport, setAirport] = useState(entries[0]?.airport || '');
  const current = entries.find(item => item.airport === airport) || entries[0];
  if (!entries.length) return <div className="panel-content"><div className="empty-panel">No ATIS data received.</div></div>;
  return <div className="panel-content"><select className="atis-select" value={current?.airport || ''} onChange={e => setAirport(e.target.value)}>{entries.map(item => <option key={item.airport} value={item.airport}>{item.airport}</option>)}</select>{current && <article className="atis-card"><header><b>{current.airport}</b><span>INFO {current.letter || '--'}</span></header><pre>{current.content || 'No ATIS text available.'}</pre><footer>EDITOR {current.editor || 'Unknown'}</footer></article>}</div>;
}

function SettingsPanel({ preferences, setPreferences, onClose }: { preferences: Preferences; setPreferences: (value: Preferences) => void; onClose: () => void }) {
  const update = (patch: Partial<Preferences>) => setPreferences({ ...preferences, ...patch });
  const updateCalibration = (patch: Partial<RadarCalibration>) => update({ calibration: { ...preferences.calibration, ...patch } });
  return <div className="modal-backdrop" onMouseDown={onClose}><section className="settings-panel" onMouseDown={e => e.stopPropagation()}><header><b>RADAR SETTINGS</b><button onClick={onClose}>×</button></header><div className="settings-grid">
    <label>Zoom sensitivity<input type="range" min="0.5" max="2" step="0.1" value={preferences.zoomSensitivity} onChange={e => update({ zoomSensitivity: Number(e.target.value) })} /></label>
    <label>Label size<input type="range" min="9" max="16" value={preferences.labelSize} onChange={e => update({ labelSize: Number(e.target.value) })} /></label>
    <label><input type="checkbox" checked={preferences.showLabels} onChange={e => update({ showLabels: e.target.checked })} /> Call signs</label>
    <label><input type="checkbox" checked={preferences.showAltitude} onChange={e => update({ showAltitude: e.target.checked })} /> Altitudes</label>
    <label><input type="checkbox" checked={preferences.showSpeed} onChange={e => update({ showSpeed: e.target.checked })} /> Speeds</label>
    <label><input type="checkbox" checked={preferences.showRings} onChange={e => update({ showRings: e.target.checked })} /> Range rings</label>
    <label><input type="checkbox" checked={preferences.mapVisible} onChange={e => update({ mapVisible: e.target.checked })} /> Map overlay</label>
    <label>Map opacity<input type="range" min="0" max="1" step="0.05" value={preferences.mapOpacity} onChange={e => update({ mapOpacity: Number(e.target.value) })} /></label>
    <label>Ring distances (NM)<input type="text" value={preferences.ringDistances.join(', ')} onChange={e => update({ ringDistances: e.target.value.split(',').map(v => Number(v.trim())).filter(v => Number.isFinite(v) && v > 0) })} /></label>
    <label>Origin X<input type="number" value={preferences.calibration.originX} onChange={e => updateCalibration({ originX: Number(e.target.value) })} /></label>
    <label>Origin Y<input type="number" value={preferences.calibration.originY} onChange={e => updateCalibration({ originY: Number(e.target.value) })} /></label>
    <label>Pixels per NM<input type="number" min="5" max="100" value={preferences.calibration.pixelsPerNm} onChange={e => updateCalibration({ pixelsPerNm: Number(e.target.value) })} /></label>
    <label>Rotation degrees<input type="number" value={preferences.calibration.rotation} onChange={e => updateCalibration({ rotation: Number(e.target.value) })} /></label>
  </div><footer><button onClick={() => setPreferences(defaultPreferences)}>RESET SETTINGS</button></footer></section></div>;
}
