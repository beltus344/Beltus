import map from '../data/kolkata-attendance-roads.json' with { type: 'json' };

const metresPerDegree = 111195;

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
