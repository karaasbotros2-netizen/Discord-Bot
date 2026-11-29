import assert from 'node:assert/strict';
import test from 'node:test';
import type { MapCalibrationPoint } from '../src/shared/types';
import {
  calibrationError,
  fitPtfsToMap,
  nearestMapCalibrationPoint,
  ptfsToMap,
  ptfsToMapAtAnchor,
  ptfsToMapFromNearestAnchor,
} from '../src/frontend/utils/airportCalibration';
import { STUDS_PER_NM } from '../src/frontend/utils/coordinates';

test('the local warp passes through every calibration anchor', () => {
  const points: MapCalibrationPoint[] = [
    { id: 'a', ptfsX: 0, ptfsY: 0, mapX: 0, mapY: 0 },
    { id: 'b', ptfsX: 100, ptfsY: 0, mapX: 100, mapY: 0 },
    { id: 'c', ptfsX: 0, ptfsY: 100, mapX: 0, mapY: 100 },
    { id: 'd', ptfsX: 100, ptfsY: 100, mapX: 130, mapY: 90 },
  ];
  const transform = fitPtfsToMap(points);

  assert.ok(transform);
  for (const point of points) {
    const projected = ptfsToMap(point.ptfsX, point.ptfsY, transform);
    assert.ok(Math.hypot(projected.x - point.mapX, projected.y - point.mapY) < 1e-6);
  }
});

test('calibration quality uses held-out anchors, not the fitted points', () => {
  const points: MapCalibrationPoint[] = [
    { id: 'a', ptfsX: 0, ptfsY: 0, mapX: 0, mapY: 0 },
    { id: 'b', ptfsX: 100, ptfsY: 0, mapX: 100, mapY: 0 },
    { id: 'c', ptfsX: 0, ptfsY: 100, mapX: 0, mapY: 100 },
    { id: 'd', ptfsX: 100, ptfsY: 100, mapX: 130, mapY: 90 },
  ];

  assert.equal(calibrationError(points.slice(0, 3)), undefined);
  assert.ok((calibrationError(points) ?? 0) > 0);
});

test('local projection uses the selected anchor and measured east/south scale', () => {
  const anchor: MapCalibrationPoint = {
    id: 'airport',
    ptfsX: 100,
    ptfsY: 200,
    mapX: 500,
    mapY: 600,
  };
  const projection = {
    east: { x: 44, y: 1 },
    south: { x: -0.5, y: 43 },
  };

  assert.deepEqual(ptfsToMapAtAnchor(anchor.ptfsX, anchor.ptfsY, anchor, projection), { x: 500, y: 600 });
  assert.deepEqual(
    ptfsToMapAtAnchor(anchor.ptfsX + STUDS_PER_NM, anchor.ptfsY + STUDS_PER_NM, anchor, projection),
    { x: 543.5, y: 644 },
  );
});

test('local projection selects the nearest airport anchor', () => {
  const points: MapCalibrationPoint[] = [
    { id: 'west', ptfsX: 0, ptfsY: 0, mapX: 10, mapY: 20 },
    { id: 'east', ptfsX: 10_000, ptfsY: 0, mapX: 100, mapY: 200 },
  ];
  const projection = {
    east: { x: 24, y: 0 },
    south: { x: 0, y: 24 },
  };

  assert.equal(nearestMapCalibrationPoint(9_000, 0, points)?.id, 'east');
  assert.deepEqual(
    ptfsToMapFromNearestAnchor(10_000, 0, points, projection),
    { x: 100, y: 200 },
  );
});
