import { useEffect, useRef } from 'react';
import type { AircraftMap, MapCalibrationPoint, WorldMapConfig } from '../../shared/types';
import { ptfsToRadar, STUDS_PER_NM, defaultCalibration, type RadarCalibration } from '../utils/coordinates';
import {
  fitPtfsToMap,
  nearestMapCalibrationPoint,
  ptfsToMap,
  ptfsToMapAtAnchor,
  ptfsToMapFromNearestAnchor,
} from '../utils/airportCalibration';

interface Props {
  aircraft: AircraftMap;
  selected: string | null;
  onSelect: (callsign: string | null) => void;
  zoom: number;
  zoomSensitivity: number;
  pan: { x: number; y: number };
  onPan: (pan: { x: number; y: number }) => void;
  onZoom: (zoom: number) => void;
  showLabels: boolean;
  showAltitude: boolean;
  showSpeed: boolean;
  showRings: boolean;
  ringDistances: number[];
  calibration: RadarCalibration;
  labelSize: number;
  mapVisible: boolean;
  mapOpacity: number;
  worldMapAsset?: string;
  worldCalibrationPoints?: MapCalibrationPoint[];
  worldMapLocalProjection?: WorldMapConfig['localProjection'];
  worldCalibrationMode?: boolean;
  onWorldCalibrationClick?: (mapX: number, mapY: number) => void;
}

export default function RadarCanvas(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  const previousRef = useRef<Record<string, { x: number; y: number; time: number }>>({});
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const worldImageRef = useRef<HTMLImageElement | null>(null);
  propsRef.current = props;

  useEffect(() => {
    if (!props.worldMapAsset) { worldImageRef.current = null; return; }
    const image = new Image();
    image.onload = () => { worldImageRef.current = image; };
    image.src = props.worldMapAsset;
  }, [props.worldMapAsset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let frame = 0;
    const resize = () => {
      const bounds = canvas.parentElement?.getBoundingClientRect();
      if (!bounds) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(bounds.width * dpr);
      canvas.height = Math.round(bounds.height * dpr);
      canvas.style.width = `${bounds.width}px`;
      canvas.style.height = `${bounds.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement!);
    resize();

    const draw = (now: number) => {
      const p = propsRef.current;
      const bounds = canvas.getBoundingClientRect();
      const w = bounds.width;
      const h = bounds.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#071018';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#183342';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < w; x += 50) { ctx.moveTo(x + p.pan.x % 50, 0); ctx.lineTo(x + p.pan.x % 50, h); }
      for (let y = 0; y < h; y += 50) { ctx.moveTo(0, y + p.pan.y % 50); ctx.lineTo(w, y + p.pan.y % 50); }
      ctx.stroke();

      if (p.mapVisible && worldImageRef.current?.complete) {
        const image = worldImageRef.current;
        const baseScale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
        const drawWidth = image.naturalWidth * baseScale * p.zoom;
        const drawHeight = image.naturalHeight * baseScale * p.zoom;
        ctx.save();
        ctx.globalAlpha = p.mapOpacity;
        ctx.drawImage(image, w / 2 - drawWidth / 2 + p.pan.x, h / 2 - drawHeight / 2 + p.pan.y, drawWidth, drawHeight);
        ctx.restore();
      }

      const cx = w / 2;
      const cy = h / 2;
      const worldPoints = p.worldCalibrationPoints ?? [];
      const worldTransform = !p.worldMapLocalProjection && worldPoints.length
        ? fitPtfsToMap(worldPoints)
        : null;
      const worldRingAnchor = p.worldMapLocalProjection
        ? nearestMapCalibrationPoint(p.calibration.originX, p.calibration.originY, worldPoints)
        : null;
      if (p.showRings) {
        for (const nm of p.ringDistances) {
          ctx.beginPath();
          ctx.strokeStyle = '#1e4a5a';
          ctx.setLineDash([4, 5]);
          const image = worldImageRef.current;
          if (p.mapVisible && image?.complete && (worldTransform || worldRingAnchor)) {
            const baseScale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
            const scale = baseScale * p.zoom;
            const left = cx - image.naturalWidth * scale / 2 + p.pan.x;
            const top = cy - image.naturalHeight * scale / 2 + p.pan.y;
            const originX = p.calibration.originX;
            const originY = p.calibration.originY;
            const radius = nm * STUDS_PER_NM;
            for (let step = 0; step <= 64; step++) {
              const angle = step / 64 * Math.PI * 2;
              const projected = p.worldMapLocalProjection && worldRingAnchor
                ? ptfsToMapAtAnchor(
                  originX + Math.cos(angle) * radius,
                  originY + Math.sin(angle) * radius,
                  worldRingAnchor,
                  p.worldMapLocalProjection,
                )
                : worldTransform
                  ? ptfsToMap(
                    originX + Math.cos(angle) * radius,
                    originY + Math.sin(angle) * radius,
                    worldTransform,
                  )
                  : null;
              if (!projected) break;
              const x = left + projected.x * scale;
              const y = top + projected.y * scale;
              if (step === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.stroke();
            const label = p.worldMapLocalProjection && worldRingAnchor
              ? ptfsToMapAtAnchor(originX, originY - radius, worldRingAnchor, p.worldMapLocalProjection)
              : worldTransform ? ptfsToMap(originX, originY - radius, worldTransform) : null;
            if (label) {
              ctx.fillStyle = '#78b0b8';
              ctx.font = '10px monospace';
              ctx.fillText(`${nm} NM`, left + label.x * scale + 5, top + label.y * scale - 4);
            }
          } else {
            const radius = nm * p.calibration.pixelsPerNm * p.zoom;
            ctx.arc(cx + p.pan.x, cy + p.pan.y, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#78b0b8';
            ctx.font = '10px monospace';
            ctx.fillText(`${nm} NM`, cx + p.pan.x + 5, cy + p.pan.y - radius - 4);
          }
          ctx.setLineDash([]);
        }
      }

      ctx.strokeStyle = '#8ca6a9'; ctx.beginPath(); ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy); ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8); ctx.stroke();

      const entries = Object.entries(p.aircraft);
      for (const [callsign, aircraft] of entries) {
        const x = Number(aircraft.position?.x);
        const y = Number(aircraft.position?.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

        let target: { x: number; y: number };
        const mapPoint = p.worldMapLocalProjection
          ? ptfsToMapFromNearestAnchor(x, y, worldPoints, p.worldMapLocalProjection)
          : worldTransform ? ptfsToMap(x, y, worldTransform) : null;
        if (p.mapVisible && worldImageRef.current?.complete && mapPoint) {
          const image = worldImageRef.current;
          const baseScale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
          const drawWidth = image.naturalWidth * baseScale * p.zoom;
          const drawHeight = image.naturalHeight * baseScale * p.zoom;
          target = {
            x: w / 2 - drawWidth / 2 + p.pan.x + mapPoint.x * baseScale * p.zoom,
            y: h / 2 - drawHeight / 2 + p.pan.y + mapPoint.y * baseScale * p.zoom,
          };
        } else {
          target = ptfsToRadar(x, y, cx, cy, p.zoom, p.pan.x, p.pan.y, p.calibration);
        }
        const previous = previousRef.current[callsign];
        let drawX = target.x;
        let drawY = target.y;
        if (previous) {
          const elapsed = Math.min(1, (now - previous.time) / 1100);
          drawX = previous.x + (target.x - previous.x) * elapsed;
          drawY = previous.y + (target.y - previous.y) * elapsed;
          if (elapsed >= 1) previousRef.current[callsign] = { x: target.x, y: target.y, time: now };
        } else {
          previousRef.current[callsign] = { x: target.x, y: target.y, time: now };
        }

        const selected = p.selected === callsign;
        const emergency = aircraft.isEmergencyOccuring;
        const heading = Number.isFinite(Number(aircraft.heading)) ? Number(aircraft.heading) : 0;
        const angle = (heading - p.calibration.rotation) * Math.PI / 180;

        ctx.save(); ctx.translate(drawX, drawY); ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(1.7, -8);
        ctx.lineTo(2.2, -2.5);
        ctx.lineTo(11, 2);
        ctx.lineTo(11, 4.2);
        ctx.lineTo(2.2, 2.4);
        ctx.lineTo(2.5, 8);
        ctx.lineTo(5.5, 10.5);
        ctx.lineTo(5.5, 12);
        ctx.lineTo(0, 10.5);
        ctx.lineTo(-5.5, 12);
        ctx.lineTo(-5.5, 10.5);
        ctx.lineTo(-2.5, 8);
        ctx.lineTo(-2.2, 2.4);
        ctx.lineTo(-11, 4.2);
        ctx.lineTo(-11, 2);
        ctx.lineTo(-2.2, -2.5);
        ctx.lineTo(-1.7, -8);
        ctx.closePath();
        ctx.fillStyle = emergency ? '#ff5d52' : selected ? '#ffffff' : aircraft.isOnGround ? '#d9a94a' : '#70dfcb'; ctx.fill();
        ctx.strokeStyle = selected ? '#67d7ff' : '#071018'; ctx.lineWidth = selected ? 2 : 1; ctx.stroke(); ctx.restore();

        if (p.showLabels) {
          ctx.fillStyle = emergency ? '#ff7770' : '#b7dbe0'; ctx.font = `${p.labelSize}px monospace`; ctx.textAlign = 'left';
          ctx.fillText(callsign, drawX + 10, drawY - 7);
          if (p.showAltitude) ctx.fillText(`${Number.isFinite(Number(aircraft.altitude)) ? aircraft.altitude : '---'} FT`, drawX + 10, drawY + 7);
          if (p.showSpeed) ctx.fillText(`${Number.isFinite(Number(aircraft.speed)) ? aircraft.speed : '---'} KT`, drawX + 10, drawY + 18);
        }
      }

      for (const key of Object.keys(previousRef.current)) if (!p.aircraft[key]) delete previousRef.current[key];
      frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const p = propsRef.current;
      const base = 1 + 0.12 * p.zoomSensitivity;
      const factor = event.deltaY < 0 ? base : 1 / base;
      const nextZoom = Math.min(8, Math.max(0.25, p.zoom * factor));
      const rect = canvas.getBoundingClientRect();
      const pointerX = event.clientX - rect.left - rect.width / 2;
      const pointerY = event.clientY - rect.top - rect.height / 2;
      const ratio = nextZoom / p.zoom;
      p.onPan({
        x: pointerX - (pointerX - p.pan.x) * ratio,
        y: pointerY - (pointerY - p.pan.y) * ratio,
      });
      p.onZoom(nextZoom);
    };
    const onPointerDown = (event: PointerEvent) => {
      dragRef.current = { x: event.clientX, y: event.clientY, panX: propsRef.current.pan.x, panY: propsRef.current.pan.y };
      canvas.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      propsRef.current.onPan({ x: drag.panX + event.clientX - drag.x, y: drag.panY + event.clientY - drag.y });
    };
    const onPointerUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (!drag) return;
      const moved = Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y);
      if (moved > 6) return;
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width / 2; const cy = rect.height / 2;
      const p = propsRef.current;
      if (p.worldCalibrationMode && worldImageRef.current?.complete && p.mapVisible) {
        const image = worldImageRef.current;
        const baseScale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
        const drawWidth = image.naturalWidth * baseScale * p.zoom;
        const drawHeight = image.naturalHeight * baseScale * p.zoom;
        const left = rect.width / 2 - drawWidth / 2 + p.pan.x;
        const top = rect.height / 2 - drawHeight / 2 + p.pan.y;
        const pointerX = event.clientX - rect.left;
        const pointerY = event.clientY - rect.top;
        if (pointerX >= left && pointerX <= left + drawWidth && pointerY >= top && pointerY <= top + drawHeight) {
          const mapX = (pointerX - left) / (baseScale * p.zoom);
          const mapY = (pointerY - top) / (baseScale * p.zoom);
          p.onWorldCalibrationClick?.(Math.round(mapX), Math.round(mapY));
          return;
        }
      }
      let nearest: string | null = null; let nearestDistance = 18;
      const worldPoints = p.worldCalibrationPoints ?? [];
      const worldTransform = !p.worldMapLocalProjection && worldPoints.length
        ? fitPtfsToMap(worldPoints)
        : null;
      const mapImage = worldImageRef.current;
      const mapScale = mapImage?.complete
        ? Math.min(rect.width / mapImage.naturalWidth, rect.height / mapImage.naturalHeight)
        : 0;
      for (const [callsign, aircraft] of Object.entries(p.aircraft)) {
        const x = Number(aircraft.position?.x); const y = Number(aircraft.position?.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        let point: { x: number; y: number };
        const mapPoint = p.worldMapLocalProjection
          ? ptfsToMapFromNearestAnchor(x, y, worldPoints, p.worldMapLocalProjection)
          : worldTransform ? ptfsToMap(x, y, worldTransform) : null;
        if (p.mapVisible && mapImage?.complete && mapPoint) {
          point = {
            x: rect.width / 2 - mapImage.naturalWidth * mapScale * p.zoom / 2 + p.pan.x + mapPoint.x * mapScale * p.zoom,
            y: rect.height / 2 - mapImage.naturalHeight * mapScale * p.zoom / 2 + p.pan.y + mapPoint.y * mapScale * p.zoom,
          };
        } else {
          point = ptfsToRadar(x, y, cx, cy, p.zoom, p.pan.x, p.pan.y, p.calibration);
        }
        const distance = Math.hypot(point.x - (event.clientX - rect.left), point.y - (event.clientY - rect.top));
        if (distance < nearestDistance) { nearest = callsign; nearestDistance = distance; }
      }
      p.onSelect(nearest);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    return () => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return <canvas ref={canvasRef} className="radar-canvas" aria-label="Live PTFS aircraft radar" />;
}
