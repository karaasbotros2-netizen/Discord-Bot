import type { MapCalibrationPoint, WorldMapConfig } from '../../shared/types';
import { STUDS_PER_NM } from './coordinates';

export interface SplineControl {
  x: number;
  y: number;
  weightX: number;
  weightY: number;
}

export interface MapTransform {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  centerX?: number;
  centerY?: number;
  coordinateScale?: number;
  controls?: SplineControl[];
}

export function nearestMapCalibrationPoint(
  x: number,
  y: number,
  points: MapCalibrationPoint[],
): MapCalibrationPoint | null {
  if (!points.length) return null;
  return points.reduce((nearest, point) => {
    const distance = (point.ptfsX - x) ** 2 + (point.ptfsY - y) ** 2;
    const nearestDistance = (nearest.ptfsX - x) ** 2 + (nearest.ptfsY - y) ** 2;
    return distance < nearestDistance ? point : nearest;
  });
}

export function ptfsToMapAtAnchor(
  x: number,
  y: number,
  anchor: MapCalibrationPoint,
  projection: NonNullable<WorldMapConfig['localProjection']>,
): { x: number; y: number } {
  const eastNm = (x - anchor.ptfsX) / STUDS_PER_NM;
  const southNm = (y - anchor.ptfsY) / STUDS_PER_NM;
  return {
    x: anchor.mapX + eastNm * projection.east.x + southNm * projection.south.x,
    y: anchor.mapY + eastNm * projection.east.y + southNm * projection.south.y,
  };
}

export function ptfsToMapFromNearestAnchor(
  x: number,
  y: number,
  points: MapCalibrationPoint[],
  projection: NonNullable<WorldMapConfig['localProjection']>,
): { x: number; y: number } | null {
  const anchor = nearestMapCalibrationPoint(x, y, points);
  return anchor ? ptfsToMapAtAnchor(x, y, anchor, projection) : null;
}

function solveLinearSystem(matrix: number[][], vector: number[]): number[] | null {
  const size = vector.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]]);

  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
    }
    if (Math.abs(augmented[pivot][column]) < 1e-12) return null;
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];

    const divisor = augmented[column][column];
    for (let value = column; value <= size; value++) augmented[column][value] /= divisor;
    for (let row = 0; row < size; row++) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let value = column; value <= size; value++) augmented[row][value] -= factor * augmented[column][value];
    }
  }

  return augmented.map(row => row[size]);
}

function radialBasis(distanceSquared: number): number {
  return distanceSquared > 0 ? distanceSquared * Math.log(distanceSquared) : 0;
}

export function fitPtfsToMap(points: MapCalibrationPoint[]): MapTransform | null {
  if (points.length < 3) return null;

  const centerX = points.reduce((sum, point) => sum + point.ptfsX, 0) / points.length;
  const centerY = points.reduce((sum, point) => sum + point.ptfsY, 0) / points.length;
  const coordinateScale = points.reduce(
    (scale, point) => Math.max(scale, Math.hypot(point.ptfsX - centerX, point.ptfsY - centerY)),
    0,
  );
  if (!Number.isFinite(coordinateScale) || coordinateScale < 1e-9) return null;

  const normalized = points.map(point => ({
    x: (point.ptfsX - centerX) / coordinateScale,
    y: (point.ptfsY - centerY) / coordinateScale,
  }));
  const size = points.length + 3;
  const matrix = Array.from({ length: size }, () => Array(size).fill(0));
  const targetX = Array(size).fill(0);
  const targetY = Array(size).fill(0);

  for (let row = 0; row < points.length; row++) {
    for (let column = 0; column < points.length; column++) {
      const dx = normalized[row].x - normalized[column].x;
      const dy = normalized[row].y - normalized[column].y;
      matrix[row][column] = radialBasis(dx * dx + dy * dy);
    }
    matrix[row][points.length] = 1;
    matrix[row][points.length + 1] = normalized[row].x;
    matrix[row][points.length + 2] = normalized[row].y;
    matrix[points.length][row] = 1;
    matrix[points.length + 1][row] = normalized[row].x;
    matrix[points.length + 2][row] = normalized[row].y;
    targetX[row] = points[row].mapX;
    targetY[row] = points[row].mapY;
  }

  const coefficientsX = solveLinearSystem(matrix, targetX);
  const coefficientsY = solveLinearSystem(matrix, targetY);
  if (!coefficientsX || !coefficientsY) return null;

  return {
    a: coefficientsX[points.length + 1],
    b: coefficientsX[points.length + 2],
    c: coefficientsX[points.length],
    d: coefficientsY[points.length + 1],
    e: coefficientsY[points.length + 2],
    f: coefficientsY[points.length],
    centerX,
    centerY,
    coordinateScale,
    controls: points.map((point, index) => ({
      x: normalized[index].x,
      y: normalized[index].y,
      weightX: coefficientsX[index],
      weightY: coefficientsY[index],
    })),
  };
}

export function ptfsToMap(x: number, y: number, transform: MapTransform): { x: number; y: number } {
  if (
    transform.centerX === undefined ||
    transform.centerY === undefined ||
    transform.coordinateScale === undefined ||
    !transform.controls
  ) {
    return {
      x: transform.a * x + transform.b * y + transform.c,
      y: transform.d * x + transform.e * y + transform.f,
    };
  }

  const normalizedX = (x - transform.centerX) / transform.coordinateScale;
  const normalizedY = (y - transform.centerY) / transform.coordinateScale;
  let mapX = transform.a * normalizedX + transform.b * normalizedY + transform.c;
  let mapY = transform.d * normalizedX + transform.e * normalizedY + transform.f;

  for (const control of transform.controls) {
    const dx = normalizedX - control.x;
    const dy = normalizedY - control.y;
    const basis = radialBasis(dx * dx + dy * dy);
    mapX += control.weightX * basis;
    mapY += control.weightY * basis;
  }

  return { x: mapX, y: mapY };
}

export function calibrationError(points: MapCalibrationPoint[]): number | undefined {
  if (points.length < 4) return undefined;

  let squaredError = 0;
  for (let index = 0; index < points.length; index++) {
    const trainingPoints = points.filter((_, pointIndex) => pointIndex !== index);
    const transform = fitPtfsToMap(trainingPoints);
    if (!transform) return undefined;
    const point = points[index];
    const projected = ptfsToMap(point.ptfsX, point.ptfsY, transform);
    squaredError += (projected.x - point.mapX) ** 2 + (projected.y - point.mapY) ** 2;
  }

  return Math.sqrt(squaredError / points.length);
}
