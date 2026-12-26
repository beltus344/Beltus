import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import map from '../data/kolkata-attendance-roads.json' with { type: 'json' };

const metresPerDegree = 111195;
const radians = Math.PI / 180;
const inflate = promisify(gunzip);
let bands;

// GeoNames CC BY 4.0. Keep the index on the server and decode three nearby
// latitude bands. Do not identify an employee with a distant town or offshore fix.
export async function nearestAttendancePlace({ latitude, longitude }) {
  bands ??= readFile(new URL('../data/attendance-places.jsonl.gz', import.meta.url))
    .then(inflate).then((bytes) => bytes.toString().split('\n')).catch((error) => {
      bands = undefined;
      throw error;
    });
  const index = await bands;
  const band = Math.floor((latitude + 90) * 4);
  let nearest = null;
  let best = 25000;
  const cosine = Math.cos(latitude * radians);
  for (let i = Math.max(0, band - 1); i <= Math.min(720, band + 1); i++) {
    for (const [lat, lon, address] of JSON.parse(index[i])) {
      if (Math.abs(lat - latitude) * metresPerDegree > best) continue;
      const a = Math.sin((lat - latitude) * radians / 2) ** 2
        + cosine * Math.cos(lat * radians) * Math.sin((lon - longitude) * radians / 2) ** 2;
      const distance = 12742000 * Math.asin(Math.sqrt(a));
      if (distance < best) {
        best = distance;
        nearest = { address, placeDistanceMetres: Math.round(distance) };
      }
    }
  }
  return nearest;
}

export function lookupKolkataRoad({ latitude, longitude, accuracy }) {
  const [south, west, north, east] = map.bounds;
  if (latitude < south || latitude > north || longitude < west || longitude > east || accuracy > 90) {
    return null;
  }

  const metresPerLongitude = metresPerDegree * Math.cos(latitude * Math.PI / 180);
  let nearestDistance = Math.min(90, Math.max(45, accuracy + 18));
  let nearestName;

  for (const [name, points] of map.roads) {
    let previousX = (points[1] / 1e6 - longitude) * metresPerLongitude;
    let previousY = (points[0] / 1e6 - latitude) * metresPerDegree;
    for (let index = 2; index < points.length; index += 2) {
      const x = (points[index + 1] / 1e6 - longitude) * metresPerLongitude;
      const y = (points[index] / 1e6 - latitude) * metresPerDegree;
      const dx = x - previousX;
      const dy = y - previousY;
      const segmentLength = dx * dx + dy * dy;
      const projection = segmentLength ? -(previousX * dx + previousY * dy) / segmentLength : 0;
      const offset = Math.min(1, Math.max(0, projection));
      const distance = Math.hypot(previousX + offset * dx, previousY + offset * dy);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestName = name;
      }
      previousX = x;
      previousY = y;
    }
  }

  return nearestName ? `Near ${nearestName}, Kolkata area, West Bengal` : null;
}
