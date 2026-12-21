export type LatLng = {lat: number; lng: number};

export type GeoPoint = {type: "Point"; coordinates: [number, number]};

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function isGeoPoint(value: unknown): value is GeoPoint {
  const point = value as GeoPoint;
  return (
    point?.type === "Point" &&
    Array.isArray(point.coordinates) &&
    point.coordinates.length === 2 &&
    isFiniteNumber(point.coordinates[0]) &&
    isFiniteNumber(point.coordinates[1])
  );
}

export function isLatLng(value: unknown): value is LatLng {
  const coords = value as LatLng;
  return isFiniteNumber(coords?.lat) && isFiniteNumber(coords?.lng);
}

export function toLatLng(value: unknown): LatLng | undefined {
  if (isGeoPoint(value)) return {lat: value.coordinates[1], lng: value.coordinates[0]};
  if (isLatLng(value)) return {lat: value.lat, lng: value.lng};
  return undefined;
}

export function toGeoPoint(value: unknown): GeoPoint | undefined {
  const coords = toLatLng(value);
  return coords ? {type: "Point", coordinates: [coords.lng, coords.lat]} : undefined;
}
