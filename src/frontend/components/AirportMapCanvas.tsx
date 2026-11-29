import { useEffect, useRef } from 'react';
import type { AirportConfig, AircraftMap } from '../../shared/types';
import { fitPtfsToMap, ptfsToMap } from '../utils/airportCalibration';

interface Props {
  airport: AirportConfig;
  aircraft: AircraftMap;
  selected: string | null;
  onSelect: (callsign: string | null) => void;
  calibrationMode?: boolean;
  onCalibrationClick?: (mapX: number, mapY: number) => void;
}

export default function AirportMapCanvas({ airport, aircraft, selected, onSelect, calibrationMode, onCalibrationClick }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageLayerRef = useRef<HTMLImageElement>(null);
  const propsRef = useRef({ airport, aircraft, selected, calibrationMode, onCalibrationClick, onSelect });
  const viewRef = useRef({ zoom: airport.defaultZoom || 1, panX: airport.defaultPanX || 0, panY: airport.defaultPanY || 0 });
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const imageSizeRef = useRef<{ width: number; height: number } | null>(null);
  propsRef.current = { airport, aircraft, selected, calibrationMode, onCalibrationClick, onSelect };

  useEffect(() => {
    viewRef.current = { zoom: airport.defaultZoom || 1, panX: airport.defaultPanX || 0, panY: airport.defaultPanY || 0 };
  }, [airport.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    let frame = 0;
    let image: HTMLImageElement | null = null;
    imageSizeRef.current = null;
    if (airport.mapAsset) {
      image = new Image();
      image.onload = () => { imageSizeRef.current = { width: image!.naturalWidth, height: image!.naturalHeight }; };
      image.src = airport.mapAsset;
    }

    const resize = () => {
      const bounds = canvas.parentElement?.getBoundingClientRect();
      if (!bounds) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(bounds.width * dpr);
      canvas.height = Math.round(bounds.height * dpr);
      canvas.style.width = `${bounds.width}px`; canvas.style.height = `${bounds.height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize); observer.observe(canvas.parentElement!); resize();

    const draw = () => {
      const p = propsRef.current;
      const bounds = canvas.getBoundingClientRect();
      const width = bounds.width; const height = bounds.height;
      const view = viewRef.current;
      context.clearRect(0, 0, width, height);
      const hasVisibleMap = !!image && image.complete && image.naturalWidth > 0 && p.airport.mapVisible;
      const imageLayer = imageLayerRef.current;
      if (imageLayer) {
        imageLayer.style.display = hasVisibleMap ? 'block' : 'none';
        if (hasVisibleMap && image) {
          const fitScale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
          imageLayer.style.width = `${image.naturalWidth * fitScale * view.zoom * p.airport.scale}px`;
          imageLayer.style.height = `${image.naturalHeight * fitScale * view.zoom * p.airport.scale}px`;
          imageLayer.style.opacity = String(p.airport.mapOpacity);
          imageLayer.style.transform = `translate(-50%, -50%) translate(${view.panX + p.airport.offsetX}px, ${view.panY + p.airport.offsetY}px) rotate(${p.airport.rotation}deg)`;
        }
      }

      if (!hasVisibleMap) {
        context.fillStyle = '#071016'; context.fillRect(0, 0, width, height);
        context.strokeStyle = '#10242b'; context.lineWidth = 1;
        context.beginPath();
        for (let x = view.panX % 40; x < width; x += 40) { context.moveTo(x, 0); context.lineTo(x, height); }
        for (let y = view.panY % 40; y < height; y += 40) { context.moveTo(0, y); context.lineTo(width, y); }
        context.stroke();
      }

      const transform = fitPtfsToMap(p.airport.calibrationPoints);
      const baseScale = image?.naturalWidth ? Math.min(width / image.naturalWidth, height / image.naturalHeight) : 1;
      const centerX = width / 2 + view.panX;
      const centerY = height / 2 + view.panY;
      const mapToScreen = (mapX: number, mapY: number) => {
        const imageWidth = image?.naturalWidth || width;
        const imageHeight = image?.naturalHeight || height;
        const dx = mapX - imageWidth / 2;
        const dy = mapY - imageHeight / 2;
        const angle = p.airport.rotation * Math.PI / 180;
        const adjustedX = (dx * Math.cos(angle) - dy * Math.sin(angle)) * baseScale * view.zoom * p.airport.scale;
        const adjustedY = (dx * Math.sin(angle) + dy * Math.cos(angle)) * baseScale * view.zoom * p.airport.scale;
        return { x: centerX + p.airport.offsetX + adjustedX, y: centerY + p.airport.offsetY + adjustedY };
      };

      for (const object of p.airport.objects) {
        if (!object.visible) continue;
        context.save(); context.strokeStyle = object.color || '#d8ad55'; context.fillStyle = object.color || '#d8ad55'; context.lineWidth = 2;
        const points = object.points || [];
        if (object.type === 'runway' && points.length >= 2) {
          const start = ptfsToMap(points[0].x, points[0].y, transform || { a: 1, b: 0, c: 0, d: 0, e: -1, f: height / 2 });
          const end = ptfsToMap(points[1].x, points[1].y, transform || { a: 1, b: 0, c: 0, d: 0, e: -1, f: height / 2 });
          const startScreen = mapToScreen(start.x, start.y);
          const endScreen = mapToScreen(end.x, end.y);
          const sx = startScreen.x; const sy = startScreen.y;
          const ex = endScreen.x; const ey = endScreen.y;
          context.lineWidth = (object.width || 40) * baseScale * view.zoom; context.strokeStyle = '#30383a'; context.beginPath(); context.moveTo(sx, sy); context.lineTo(ex, ey); context.stroke();
          context.lineWidth = 2; context.setLineDash([12, 10]); context.strokeStyle = '#c7cfbc'; context.beginPath(); context.moveTo(sx, sy); context.lineTo(ex, ey); context.stroke(); context.setLineDash([]);
        } else if ((object.type.includes('taxiway') || object.type === 'line') && points.length >= 2) {
          context.beginPath();
          points.forEach((point, index) => {
            const mapPoint = transform ? ptfsToMap(point.x, point.y, transform) : { x: point.x, y: point.y };
            const screen = mapToScreen(mapPoint.x, mapPoint.y);
            const px = screen.x;
            const py = screen.y;
            if (index === 0) context.moveTo(px, py); else context.lineTo(px, py);
          });
          context.lineWidth = object.type === 'taxiway' ? 12 * baseScale * view.zoom : 3; context.strokeStyle = object.type.includes('taxiway') ? '#5b6662' : object.color || '#d8ad55'; context.stroke();
          if (object.type.includes('taxiway') || object.type === 'taxiway-centerline') { context.lineWidth = 2; context.setLineDash([10, 7]); context.strokeStyle = '#e0bd38'; context.beginPath(); points.forEach((point, index) => { const mapPoint = transform ? ptfsToMap(point.x, point.y, transform) : { x: point.x, y: point.y }; const screen = mapToScreen(mapPoint.x, mapPoint.y); if (index === 0) context.moveTo(screen.x, screen.y); else context.lineTo(screen.x, screen.y); }); context.stroke(); context.setLineDash([]); }
        } else if (points.length >= 3) {
          context.beginPath(); points.forEach((point, index) => { const mapPoint = transform ? ptfsToMap(point.x, point.y, transform) : { x: point.x, y: point.y }; const screen = mapToScreen(mapPoint.x, mapPoint.y); if (index === 0) context.moveTo(screen.x, screen.y); else context.lineTo(screen.x, screen.y); }); context.closePath(); context.globalAlpha = 0.35; context.fill(); context.globalAlpha = 1; context.stroke();
        } else if (object.x != null && object.y != null) {
          const mapPoint = transform ? ptfsToMap(object.x, object.y, transform) : { x: object.x, y: object.y }; const screen = mapToScreen(mapPoint.x, mapPoint.y); context.beginPath(); context.arc(screen.x, screen.y, 5, 0, Math.PI * 2); context.fill(); if (object.name) { context.font = '10px monospace'; context.fillText(object.name, screen.x + 7, screen.y - 5); }
        }
        context.restore();
      }

      if (p.airport.calibrated && transform) {
        for (const [callsign, aircraft] of Object.entries(p.aircraft)) {
          const x = Number(aircraft.position?.x); const y = Number(aircraft.position?.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const mapPoint = ptfsToMap(x, y, transform);
          const screen = mapToScreen(mapPoint.x, mapPoint.y);
          const px = screen.x;
          const py = screen.y;
          const heading = Number(aircraft.heading) || 0;
          context.save(); context.translate(px, py); context.rotate(heading * Math.PI / 180);
          context.fillStyle = aircraft.isEmergencyOccuring ? '#ff6258' : callsign === p.selected ? '#ffffff' : aircraft.isOnGround ? '#dda84e' : '#70dcca';
          context.beginPath(); context.moveTo(0, -9); context.lineTo(6, 7); context.lineTo(0, 4); context.lineTo(-6, 7); context.closePath(); context.fill(); context.restore();
          context.fillStyle = aircraft.isEmergencyOccuring ? '#ff6258' : '#c3dada'; context.font = '10px monospace'; context.fillText(callsign, px + 9, py - 6);
        }
      }

      for (const point of p.airport.calibrationPoints) {
        const screen = mapToScreen(point.mapX, point.mapY);
        const px = screen.x;
        const py = screen.y;
        context.beginPath(); context.fillStyle = '#6ed7c6'; context.arc(px, py, 5, 0, Math.PI * 2); context.fill();
      }
      frame = requestAnimationFrame(draw);
    }; frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [airport.id, airport.mapAsset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const view = viewRef.current;
      const mouseX = event.clientX - rect.left - rect.width / 2;
      const mouseY = event.clientY - rect.top - rect.height / 2;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const next = Math.min(12, Math.max(0.25, view.zoom * factor));
      view.panX = mouseX - (mouseX - view.panX) * (next / view.zoom);
      view.panY = mouseY - (mouseY - view.panY) * (next / view.zoom);
      view.zoom = next;
    };
    const down = (event: PointerEvent) => { dragRef.current = { x: event.clientX, y: event.clientY, panX: viewRef.current.panX, panY: viewRef.current.panY }; canvas.setPointerCapture(event.pointerId); };
    const move = (event: PointerEvent) => { const drag = dragRef.current; if (!drag) return; viewRef.current.panX = drag.panX + event.clientX - drag.x; viewRef.current.panY = drag.panY + event.clientY - drag.y; };
    const up = (event: PointerEvent) => {
      const drag = dragRef.current; dragRef.current = null;
      if (!drag) return;
      const rect = canvas.getBoundingClientRect();
      if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) < 5) {
        if (propsRef.current.calibrationMode) {
          const size = imageSizeRef.current;
          const airport = propsRef.current.airport;
          const baseScale = size ? Math.min(rect.width / size.width, rect.height / size.height) : 1;
          const centerX = rect.width / 2 + viewRef.current.panX + airport.offsetX;
          const centerY = rect.height / 2 + viewRef.current.panY + airport.offsetY;
          const screenDx = event.clientX - rect.left - centerX;
          const screenDy = event.clientY - rect.top - centerY;
          const scaledDx = screenDx / (baseScale * viewRef.current.zoom * airport.scale);
          const scaledDy = screenDy / (baseScale * viewRef.current.zoom * airport.scale);
          const angle = -airport.rotation * Math.PI / 180;
          const mapDx = scaledDx * Math.cos(angle) - scaledDy * Math.sin(angle);
          const mapDy = scaledDx * Math.sin(angle) + scaledDy * Math.cos(angle);
          const mapX = size ? mapDx + size.width / 2 : mapDx + rect.width / 2;
          const mapY = size ? mapDy + size.height / 2 : mapDy + rect.height / 2;
          propsRef.current.onCalibrationClick?.(Math.round(mapX), Math.round(mapY));
          return;
        }
        const p = propsRef.current; const transform = fitPtfsToMap(p.airport.calibrationPoints); if (!transform) return;
        const width = rect.width; const height = rect.height; const view = viewRef.current; const centerX = width / 2 + view.panX; const centerY = height / 2 + view.panY;
        let nearest: string | null = null; let distance = 18;
        const size = imageSizeRef.current;
        const baseScale = size ? Math.min(width / size.width, height / size.height) : 1;
        for (const [callsign, aircraft] of Object.entries(p.aircraft)) {
          const mapPoint = ptfsToMap(Number(aircraft.position?.x), Number(aircraft.position?.y), transform);
          const dx = mapPoint.x - (size?.width || width) / 2;
          const dy = mapPoint.y - (size?.height || height) / 2;
          const angle = p.airport.rotation * Math.PI / 180;
          const adjustedX = (dx * Math.cos(angle) - dy * Math.sin(angle)) * baseScale * view.zoom * p.airport.scale;
          const adjustedY = (dx * Math.sin(angle) + dy * Math.cos(angle)) * baseScale * view.zoom * p.airport.scale;
          const screenX = centerX + p.airport.offsetX + adjustedX;
          const screenY = centerY + p.airport.offsetY + adjustedY;
          const current = Math.hypot(screenX - (event.clientX - rect.left), screenY - (event.clientY - rect.top));
          if (current < distance) { nearest = callsign; distance = current; }
        }
        p.onSelect(nearest);
      }
    };
    canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up);
    return () => { canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); };
  }, []);

  return <>
    {airport.mapAsset && <img ref={imageLayerRef} className="airport-map-image" src={airport.mapAsset} alt="" draggable={false} />}
    <canvas ref={canvasRef} className="airport-canvas" />
  </>;
}
