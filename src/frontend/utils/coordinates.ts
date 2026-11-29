export const STUDS_PER_NM = 3307.14286;

export interface RadarCalibration {
  originX: number;
  originY: number;
  pixelsPerNm: number;
  rotation: number;
}

export const defaultCalibration: RadarCalibration = {
  originX: 0,
  originY: 0,
  pixelsPerNm: 20,
  rotation: 0,
};

export function ptfsToRadar(
  x: number,
  y: number,
  centerX: number,
  centerY: number,
  zoom: number,
  panX: number,
  panY: number,
  calibration: RadarCalibration,
): { x: number; y: number } {
  const dxNm = (x - calibration.originX) / STUDS_PER_NM;
  const dyNm = (y - calibration.originY) / STUDS_PER_NM;
  const radians = calibration.rotation * Math.PI / 180;
  const rotatedX = dxNm * Math.cos(radians) - dyNm * Math.sin(radians);
  const rotatedY = dxNm * Math.sin(radians) + dyNm * Math.cos(radians);
  return {
    x: centerX + panX + rotatedX * calibration.pixelsPerNm * zoom,
    y: centerY + panY - rotatedY * calibration.pixelsPerNm * zoom,
  };
}
