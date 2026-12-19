export const attendancePhotoSize = 720;

// Match the centered square shown by the camera preview, even on widescreen devices.
export function drawAttendanceFrame(camera, canvas) {
  const { videoWidth, videoHeight } = camera;
  const side = Math.min(videoWidth, videoHeight);
  canvas.width = canvas.height = attendancePhotoSize;
  canvas.getContext('2d').drawImage(camera, (videoWidth - side) / 2, (videoHeight - side) / 2,
    side, side, 0, 0, canvas.width, canvas.height);
}

export function checkFace(detections, width, height) {
  if (detections.length > 1) throw new Error('Multiple faces detected. Retake the photo with one person in view.');
  const face = detections[0]?.boundingBox;
  if (!face || face.width < width * 0.12 || face.height < height * 0.12
    || face.originX < 0 || face.originY < 0 || face.originX + face.width > width || face.originY + face.height > height) {
    throw new Error('A clear face was not detected. Face the camera, move closer, and try better lighting.');
  }
}

export function getAttendancePosition(geolocation) {
  if (!geolocation) return Promise.reject(new Error('Location is unavailable in this browser. Use an attendance exception if needed.'));
  return new Promise((resolve, reject) => geolocation.getCurrentPosition(({ coords, timestamp }) => {
    resolve({
      latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy,
      capturedAt: new Date(timestamp).toISOString(),
    });
  }, ({ code }) => {
    reject(new Error(code === 1
      ? 'Location permission was denied. Allow location access, then retry or request an attendance exception.'
      : 'A location fix was not available. Move to an open area or try again.'));
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }));
}
