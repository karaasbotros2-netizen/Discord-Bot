import { useEffect, useMemo, useState } from 'react';
import { Crosshair, Plus, Search, Settings2, Upload, X } from 'lucide-react';
import type { AirportConfig, AircraftMap, MapCalibrationPoint, MapObject, RadarSnapshot } from '../../shared/types';
import AirportMapCanvas from './AirportMapCanvas';
import RadarCanvas from './RadarCanvas';
import { calibrationError, fitPtfsToMap } from '../utils/airportCalibration';

export type ViewMode = 'airport' | 'tower' | 'radar' | 'combined';

interface Props {
  aircraft: AircraftMap;
  flightPlans: RadarSnapshot['mainFlightPlans'];
  selected: string | null;
  onSelect: (callsign: string | null) => void;
  viewMode: ViewMode;
  radarProps: React.ComponentProps<typeof RadarCanvas>;
}

export default function AirportWorkspace({ aircraft, flightPlans, selected, onSelect, viewMode, radarProps }: Props) {
  const [airports, setAirports] = useState<AirportConfig[]>([]);
  const [airport, setAirport] = useState<AirportConfig | null>(null);
  const [search, setSearch] = useState('');
  const [wizard, setWizard] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [position, setPosition] = useState('GND');
  const [nameDraft, setNameDraft] = useState('');
  const [icaoDraft, setIcaoDraft] = useState('');
  const [pendingPoint, setPendingPoint] = useState<{ mapX: number; mapY: number } | null>(null);
  const [pointPtfsX, setPointPtfsX] = useState('');
  const [pointPtfsY, setPointPtfsY] = useState('');

  useEffect(() => {
    fetch('/api/airports').then(r => r.json()).then((items: AirportConfig[]) => {
      setAirports(items);
      const last = localStorage.getItem('ptfs-last-airport');
      setAirport(items.find(item => item.id === last) || items[0] || null);
    });
  }, []);

  useEffect(() => {
    if (airport) {
      localStorage.setItem('ptfs-last-airport', airport.id);
      fetch(`/api/airports/${airport.id}/recent`, { method: 'POST' });
    }
  }, [airport?.id]);

  async function saveAirport(next: AirportConfig) {
    const response = await fetch('/api/airports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
    const saved = await response.json() as AirportConfig;
    setAirport(saved);
    setAirports(items => items.some(item => item.id === saved.id) ? items.map(item => item.id === saved.id ? saved : item) : [...items, saved]);
  }

  async function uploadMap(file: File) {
    if (!airport) return;
    const form = new FormData(); form.append('map', file);
    const response = await fetch(`/api/airports/${airport.id}/map`, { method: 'POST', body: form });
    const saved = await response.json() as AirportConfig;
    if (saved.id) { setAirport(saved); setAirports(items => items.map(item => item.id === saved.id ? saved : item)); }
  }

  async function removeMap() {
    if (!airport) return;
    const response = await fetch(`/api/airports/${airport.id}/map`, { method: 'DELETE' });
    const saved = await response.json() as AirportConfig;
    setAirport(saved); setAirports(items => items.map(item => item.id === saved.id ? saved : item));
  }

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return airports.filter(item => !query || item.icao.toLowerCase().includes(query) || item.name.toLowerCase().includes(query)).sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.recentAt - a.recentAt);
  }, [airports, search]);

  function selectCalibrationPoint(mapX: number, mapY: number) {
    setPendingPoint({ mapX, mapY });
    setPointPtfsX('');
    setPointPtfsY('');
  }

  async function addCalibrationPoint() {
    if (!airport || !pendingPoint) return;
    const ptfsX = Number(pointPtfsX); const ptfsY = Number(pointPtfsY);
    if (!Number.isFinite(ptfsX) || !Number.isFinite(ptfsY)) return;
    const point: MapCalibrationPoint = { id: crypto.randomUUID(), ...pendingPoint, ptfsX, ptfsY };
    const calibrationPoints = [...airport.calibrationPoints, point];
    const transform = fitPtfsToMap(calibrationPoints);
    await saveAirport({
      ...airport,
      calibrationPoints,
      calibrated: calibrationPoints.length >= 3 && !!transform,
      calibrationError: transform ? calibrationError(calibrationPoints) : undefined,
    });
    setPendingPoint(null);
    setPointPtfsX('');
    setPointPtfsY('');
  }

  async function updateCalibrationPoint(pointId: string, ptfsX: number, ptfsY: number) {
    if (!airport || !Number.isFinite(ptfsX) || !Number.isFinite(ptfsY)) return;
    const calibrationPoints = airport.calibrationPoints.map(point => point.id === pointId ? { ...point, ptfsX, ptfsY } : point);
    const transform = fitPtfsToMap(calibrationPoints);
    await saveAirport({
      ...airport,
      calibrationPoints,
      calibrated: calibrationPoints.length >= 3 && !!transform,
      calibrationError: transform ? calibrationError(calibrationPoints) : undefined,
    });
  }

  async function addObject(type: MapObject['type']) {
    if (!airport) return;
    const name = prompt(`Name for ${type}`, type) || type;
    const x = Number(prompt('PTFS X coordinate', '0')); const y = Number(prompt('PTFS Y coordinate', '0'));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const object: MapObject = { id: crypto.randomUUID(), type, name, x, y, visible: true, color: type.includes('taxiway') ? '#e0bd38' : '#70b8b0', width: type === 'runway' ? 40 : undefined };
    await saveAirport({ ...airport, objects: [...airport.objects, object] });
  }

  async function createAirport() {
    const name = nameDraft.trim(); const icao = icaoDraft.trim().toUpperCase();
    if (!name || !icao) return;
    await saveAirport({ id: icao.toLowerCase(), name, icao, description: 'Custom PTFS airport', mapType: 'none', mapOpacity: 1, mapVisible: true, calibrated: false, calibrationPoints: [], objects: [], runwayStatuses: [], originX: 0, originY: 0, scale: 1, rotation: 0, offsetX: 0, offsetY: 0, favorite: false, recentAt: Date.now(), defaultZoom: 1, defaultPanX: 0, defaultPanY: 0 });
    setWizard(false); setNameDraft(''); setIcaoDraft('');
  }

  if (!airport) return <div className="airport-empty">Loading airport configurations...</div>;

  const isPoorCalibration = airport.calibrationError !== undefined && airport.calibrationError > 25;

  return (
    <div className={`airport-workspace ${viewMode}`}>
      <div className="airport-commandbar">
        <div className="airport-search"><Search size={14} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="ICAO or airport name" /><select value={airport.id} onChange={e => { const selectedAirport = airports.find(item => item.id === e.target.value); if (selectedAirport) setAirport(selectedAirport); }}>{filtered.map(item => <option key={item.id} value={item.id}>{item.icao} - {item.name}</option>)}</select></div>
        <button className={airport.favorite ? 'active' : ''} onClick={() => saveAirport({ ...airport, favorite: !airport.favorite })}>★</button>
        <label className="position-select">POS<select value={position} onChange={e => setPosition(e.target.value)}><option>GND</option><option>TWR</option><option>APP</option><option>DEP</option><option>CTR</option><option>CUSTOM</option></select></label>
        <button onClick={() => setWizard(true)}><Plus size={14} /> ADD AIRPORT</button>
      </div>

      {viewMode === 'combined' ? <div className="combined-view"><div><AirportMapCanvas airport={airport} aircraft={aircraft} selected={selected} onSelect={onSelect} calibrationMode={calibrating} onCalibrationClick={selectCalibrationPoint} /></div><div><RadarCanvas {...radarProps} /></div></div> : <div className="airport-map-view"><AirportMapCanvas airport={airport} aircraft={aircraft} selected={selected} onSelect={onSelect} calibrationMode={calibrating} onCalibrationClick={selectCalibrationPoint} /></div>}

      <div className="map-toolbars">
        <div className="map-tools"><label title="Upload map asset"><Upload size={15} /><input type="file" accept=".png,.jpg,.jpeg,.webp,.svg" onChange={e => e.target.files?.[0] && uploadMap(e.target.files[0])} /></label><button title="Map settings" onClick={() => setCalibrating(value => !value)} className={calibrating ? 'active' : ''}><Crosshair size={15} /></button><button title="Remove map" onClick={removeMap}><X size={15} /></button><button title="Add runway" onClick={() => addObject('runway')}>RWY</button><button title="Add taxiway" onClick={() => addObject('taxiway-centerline')}>TXI</button><button title="Add point" onClick={() => addObject('point')}>PT</button></div>
      </div>

      {airport.mapAttribution && <a className="airport-map-credit" href={airport.mapAttribution.url} target="_blank" rel="noreferrer">{airport.mapAttribution.label} · {airport.mapAttribution.license}</a>}
      {!airport.calibrated && <div className="map-warning"><b>{!airport.mapAsset ? 'AIRPORT MAP NOT CONFIGURED' : airport.mapType === 'svg' ? 'VECTOR CHART READY' : 'AIRPORT MAP READY'}</b><span>{airport.mapAsset ? 'Zoom to inspect the airport. Calibrate the map to PTFS coordinates to plot live aircraft.' : 'Upload a map and calibrate it to PTFS coordinates to enable accurate ground mapping.'}</span></div>}
      {airport.calibrated && isPoorCalibration && <div className="map-warning poor"><b>CALIBRATION POOR</b><span>{airport.calibrationError?.toFixed(1)} px leave-one-out error. Add or correct reference points.</span></div>}

      {airport.calibrated && <div className="calibration-ok">CALIBRATION {airport.calibrationError !== undefined ? `${airport.calibrationError.toFixed(1)} px LOO` : 'READY · ADD A 4TH POINT TO CHECK'}</div>}

      {calibrating && <div className="calibration-panel"><header><b>MAP CALIBRATION</b><span>{airport.calibrationPoints.length}/3 minimum</span></header>
        <div className="calibration-step"><b>MAP ALIGNMENT</b><label>Scale<input type="range" min="0.25" max="4" step="0.01" value={airport.scale} onChange={e => saveAirport({ ...airport, scale: Number(e.target.value) })} /></label><label>Rotation<input type="number" value={airport.rotation} onChange={e => saveAirport({ ...airport, rotation: Number(e.target.value) })} /><span>degrees</span></label><label>X offset<input type="number" value={airport.offsetX} onChange={e => saveAirport({ ...airport, offsetX: Number(e.target.value) })} /></label><label>Y offset<input type="number" value={airport.offsetY} onChange={e => saveAirport({ ...airport, offsetY: Number(e.target.value) })} /></label></div>
        {pendingPoint ? <div className="pending-point"><b>NEW POINT</b><span>Map pixel {pendingPoint.mapX}, {pendingPoint.mapY}</span><label>PTFS X<input type="number" value={pointPtfsX} onChange={e => setPointPtfsX(e.target.value)} /></label><label>PTFS Y<input type="number" value={pointPtfsY} onChange={e => setPointPtfsY(e.target.value)} /></label>{selected && aircraft[selected]?.position && <button className="use-selected-aircraft" onClick={() => { setPointPtfsX(String(aircraft[selected].position?.x ?? '')); setPointPtfsY(String(aircraft[selected].position?.y ?? '')); }}>USE SELECTED {selected} POSITION</button>}<button onClick={addCalibrationPoint} disabled={pointPtfsX === '' || pointPtfsY === ''}>ADD POINT</button></div> : <div className="calibration-hint">Click a fixed landmark on the map, then enter its live PTFS X/Y coordinates.</div>}
        <div className="calibration-list">{airport.calibrationPoints.map((point, index) => <div key={point.id} className="calibration-row"><b>{index + 1}</b><span>{point.mapX}, {point.mapY}</span><input aria-label={`Point ${index + 1} PTFS X`} type="number" value={point.ptfsX} onChange={e => updateCalibrationPoint(point.id, Number(e.target.value), point.ptfsY)} /><input aria-label={`Point ${index + 1} PTFS Y`} type="number" value={point.ptfsY} onChange={e => updateCalibrationPoint(point.id, point.ptfsX, Number(e.target.value))} /><button onClick={() => saveAirport({ ...airport, calibrationPoints: airport.calibrationPoints.filter(item => item.id !== point.id), calibrated: false })}>×</button></div>)}</div>
        <button className="reset-calibration" onClick={() => saveAirport({ ...airport, calibrationPoints: [], calibrated: false, calibrationError: undefined, scale: 1, rotation: 0, offsetX: 0, offsetY: 0 })}>RESET CALIBRATION</button>
      </div>}

      {wizard && <div className="airport-wizard"><header><b>ADD PTFS AIRPORT</b><button onClick={() => setWizard(false)}>×</button></header><label>Airport name<input value={nameDraft} onChange={e => setNameDraft(e.target.value)} /></label><label>ICAO code<input value={icaoDraft} onChange={e => setIcaoDraft(e.target.value.toUpperCase())} /></label><div className="wizard-actions"><button onClick={createAirport}>CREATE AIRPORT</button><button onClick={() => setWizard(false)}>CANCEL</button></div></div>}

      <div className="airport-ops"><header><b>{airport.icao} / {position}</b><span>LOCAL CONTROLLER RECORD</span></header><div className="selected-strip"><b>{selected || 'NO AIRCRAFT SELECTED'}</b>{selected && flightPlans[selected.toUpperCase()] ? <span>{flightPlans[selected.toUpperCase()].departing || '---'} → {flightPlans[selected.toUpperCase()].arriving || '---'} / {flightPlans[selected.toUpperCase()].aircraft || '---'}</span> : <span>{selected ? 'No flight plan filed.' : 'Select live traffic'}</span>}</div></div>
    </div>
  );
}
