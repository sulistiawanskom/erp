export interface AttendanceSettings {
  storeLatitude: number | null;
  storeLongitude: number | null;
  radiusMeters: number;
  attendanceTypes: string[];
}

export interface AttendanceRecord {
  staffUid: string;
  staffName: string;
  date: string;
  type: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  createdAt?: unknown;
}

export const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = {
  storeLatitude: null,
  storeLongitude: null,
  radiusMeters: 100,
  attendanceTypes: ["Masuk"]
};

export function normalizeAttendanceSettings(value: unknown): AttendanceSettings {
  if (typeof value !== "object" || value === null) {
    return { ...DEFAULT_ATTENDANCE_SETTINGS };
  }
  const data = value as Record<string, unknown>;
  const latitude = data.storeLatitude;
  const longitude = data.storeLongitude;
  const radius = data.radiusMeters;
  const types = Array.isArray(data.attendanceTypes)
    ? [...new Set(data.attendanceTypes
        .filter((type): type is string => typeof type === "string")
        .map((type) => type.trim())
        .filter(Boolean))]
    : DEFAULT_ATTENDANCE_SETTINGS.attendanceTypes;

  return {
    storeLatitude: typeof latitude === "number" && latitude >= -90 && latitude <= 90 ? latitude : null,
    storeLongitude: typeof longitude === "number" && longitude >= -180 && longitude <= 180 ? longitude : null,
    radiusMeters: typeof radius === "number" && Number.isFinite(radius) && radius > 0 ? radius : DEFAULT_ATTENDANCE_SETTINGS.radiusMeters,
    attendanceTypes: types
  };
}

export function calculateDistanceMeters(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number
): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(latitudeB - latitudeA);
  const longitudeDelta = radians(longitudeB - longitudeA);
  const haversine = Math.min(1, Math.max(0, Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB))
    * Math.sin(longitudeDelta / 2) ** 2));
  const centralAngle = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  return 6_371_000 * centralAngle;
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getAttendanceRecordId(staffUid: string, date: string, type: string): string {
  return `${staffUid}_${date}_${encodeURIComponent(type)}`;
}
