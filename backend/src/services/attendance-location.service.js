import { env } from '../config/env.js';
import { AttendanceLocation } from '../models/attendance.model.js';
import { lookupKolkataRoad, nearestAttendancePlace } from './attendance-local-address.js';

export const addressLookupEnabled = true;

async function lookupPrivateAddress({ latitude, longitude, accuracy }) {
  const url = new URL(env.ATTENDANCE_REVERSE_GEOCODER_URL);
  url.searchParams.set('lat', latitude.toFixed(4));
  url.searchParams.set('lon', longitude.toFixed(4));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('zoom', accuracy <= 75 ? '17' : accuracy <= 500 ? '14' : '10');
  url.searchParams.set('layer', 'address');
  url.searchParams.set('accept-language', 'en');

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Beltus Attendance' },
      redirect: 'error',
      signal: AbortSignal.timeout(2200),
    });
    if (response.ok) {
      const result = await response.json();
      if (typeof result?.display_name === 'string') return result.display_name.replace(/\s+/g, ' ').trim().slice(0, 320) || null;
    }
  } catch {
    // GPS remains usable when the optional address service is unavailable.
  }
  return null;
}

export async function lookupAttendancePlace(point) {
  const privateAddress = env.ATTENDANCE_REVERSE_GEOCODER_URL ? await lookupPrivateAddress(point) : null;
  const address = privateAddress || lookupKolkataRoad(point);
  return address ? { address } : nearestAttendancePlace(point);
}

export async function resolveAttendanceLocation(filter) {
  const location = await AttendanceLocation.findOne({ ...filter, expiresAt: { $gt: new Date() } }).lean();
  if (!location || location.point.address) return location?.point ?? null;
  const place = await lookupAttendancePlace(location.point);
  if (!place) return location.point;
  const point = { ...location.point, ...place };
  const saved = await AttendanceLocation.updateOne(
    { _id: location._id, expiresAt: { $gt: new Date() } },
    { $set: { point } },
  );
  return saved.matchedCount ? point : null;
}

export async function attachAttendanceLocations(records, now) {
  const ids = records.filter(Boolean).map(({ id }) => id);
  const points = await AttendanceLocation.find({ recordId: { $in: ids }, expiresAt: { $gt: now } }).lean();
  return records.map((record) => record && {
    ...record,
    checkInLocation: points.find((point) => String(point.recordId) === record.id && point.action === 'check-in')?.point,
    checkOutLocation: points.find((point) => String(point.recordId) === record.id && point.action === 'check-out')?.point,
  });
}
