import assert from 'node:assert/strict';
import test from 'node:test';
import { checkFace, drawAttendanceFrame, getAttendancePosition } from '../lib/attendance-browser.mjs';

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
});
