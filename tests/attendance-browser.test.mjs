import assert from 'node:assert/strict';
import test from 'node:test';
import { canConfirmAttendance, checkFace, drawAttendanceFrame, getAttendancePosition } from '../lib/attendance-browser.mjs';

test('attendance matches the square preview on landscape and portrait cameras', () => {
  for (const [videoWidth, videoHeight, x, y, side] of [[1280, 720, 280, 0, 720], [480, 640, 0, 80, 480]]) {
    const camera = { videoWidth, videoHeight };
    let args;
    const canvas = { getContext: () => ({ drawImage: (...values) => { args = values; } }) };
    drawAttendanceFrame(camera, canvas);
    assert.deepEqual([canvas.width, canvas.height], [720, 720]);
    assert.deepEqual(args, [camera, x, y, side, side, 0, 0, 720, 720]);
  }
});

test('face capture rejects empty frames, multiple faces, and faces outside the frame', () => {
  const face = { boundingBox: { width: 220, height: 220, originX: 50, originY: 20 } };
  assert.doesNotThrow(() => checkFace([face], 640, 480));
  assert.throws(() => checkFace([], 640, 480), /clear face/);
  assert.throws(() => checkFace([face, face], 640, 480), /Multiple faces/);
  assert.throws(() => checkFace([{ boundingBox: { ...face.boundingBox, originX: -10 } }], 640, 480), /clear face/);
});

test('GPS uses a fresh position and returns only the requested coordinates', async () => {
  const location = await getAttendancePosition({ getCurrentPosition(resolve, _reject, options) {
    assert.equal(options.maximumAge, 0);
    resolve({ coords: { latitude: 1, longitude: 2, accuracy: 12, heading: 21 }, timestamp: 0 });
  } });
  assert.deepEqual(location, { latitude: 1, longitude: 2, accuracy: 12, capturedAt: '1970-01-01T00:00:00.000Z' });
  await assert.rejects(getAttendancePosition({ getCurrentPosition(_resolve, reject) { reject({ code: 1 }); } }), /permission was denied/);
  await assert.rejects(getAttendancePosition(undefined), /unavailable/);
  await assert.rejects(getAttendancePosition({ getCurrentPosition(resolve) {
    resolve({ coords: { latitude: 1, longitude: NaN, accuracy: 3 }, timestamp: Date.now() });
  } }), /invalid position/);
});

test('login requires a fresh, named, server-reviewed position for the captured photo', () => {
  const now = Date.now();
  const ready = {
    stage: 'review', action: 'check-in', address: 'Mapped place', reviewToken: 'verified', photo: 'login.jpeg',
    location: { capturedAt: new Date(now).toISOString(), latitude: 22.62, longitude: 88.47, accuracy: 14 },
  };
  assert.equal(canConfirmAttendance(ready, now), true);
  for (const change of [{ stage: 'lookup' }, { stage: 'retry' }, { location: null }, { reviewToken: '' },
    { address: '  ' }, { photo: null }]) {
    assert.equal(canConfirmAttendance({ ...ready, ...change }, now), false);
  }
  assert.equal(canConfirmAttendance(ready, now + 120000), false);
  assert.equal(canConfirmAttendance(ready, now - 16000), false);
  assert.equal(canConfirmAttendance({ ...ready, action: 'check-out', address: null, reviewToken: null, photo: null }, now), true);
});
