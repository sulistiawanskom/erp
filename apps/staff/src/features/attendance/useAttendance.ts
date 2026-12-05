import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot, serverTimestamp, writeBatch } from "firebase/firestore";
import {
  calculateDistanceMeters,
  appendAuditEventToBatch,
  db,
  DEFAULT_ATTENDANCE_SETTINGS,
  getAttendanceRecordId,
  getLocalDateKey,
  normalizeAttendanceSettings,
  type AttendanceRecord,
  type AttendanceSettings
} from "@wawancellcomp/shared";

type GeolocationStatus = "checking" | "ready" | "error";

interface DevicePosition {
  latitude: number;
  longitude: number;
  accuracy: number;
}

interface UseAttendanceOptions {
  staffUid: string;
  staffName: string;
}

export function useAttendance({ staffUid, staffName }: UseAttendanceOptions) {
  const [settings, setSettings] = useState<AttendanceSettings>({ ...DEFAULT_ATTENDANCE_SETTINGS });
  const [settingsReady, setSettingsReady] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [position, setPosition] = useState<DevicePosition | null>(null);
  const [geolocationStatus, setGeolocationStatus] = useState<GeolocationStatus>("checking");
  const [geolocationError, setGeolocationError] = useState("");
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, AttendanceRecord>>({});
  const [recordsReady, setRecordsReady] = useState(false);
  const [recordsError, setRecordsError] = useState("");
  const [today, setToday] = useState(getLocalDateKey());

  useEffect(() => {
    if (!db) {
      setSettingsReady(true);
      setSettingsError("Firebase belum dikonfigurasi.");
      return;
    }
    return onSnapshot(
      doc(db, "settings", "attendance"),
      (snapshot) => {
        setSettings(snapshot.exists()
          ? normalizeAttendanceSettings(snapshot.data())
          : { ...DEFAULT_ATTENDANCE_SETTINGS });
        setSettingsReady(true);
        setSettingsError("");
      },
      (snapshotError) => {
        setSettingsError(snapshotError.message);
        setSettingsReady(true);
      }
    );
  }, []);

  useEffect(() => {
    if (!settingsReady || settings.storeLatitude === null || settings.storeLongitude === null) {
      setPosition(null);
      setGeolocationStatus("checking");
      return;
    }
    if (!navigator.geolocation) {
      setGeolocationStatus("error");
      setGeolocationError("Browser ini tidak mendukung Geolocation API.");
      return;
    }

    setGeolocationStatus("checking");
    setGeolocationError("");
    const watchId = navigator.geolocation.watchPosition(
      (devicePosition) => {
        setPosition({
          latitude: devicePosition.coords.latitude,
          longitude: devicePosition.coords.longitude,
          accuracy: devicePosition.coords.accuracy
        });
        setGeolocationStatus("ready");
        setGeolocationError("");
      },
      (locationError) => {
        const message = locationError.code === locationError.PERMISSION_DENIED
          ? "Izin lokasi ditolak. Aktifkan izin lokasi untuk presensi."
          : locationError.code === locationError.POSITION_UNAVAILABLE
            ? "Lokasi perangkat tidak tersedia saat ini."
            : "Permintaan lokasi melewati batas waktu. Coba muat ulang halaman.";
        setGeolocationStatus("error");
        setGeolocationError(message);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [settingsReady, settings.storeLatitude, settings.storeLongitude]);

  useEffect(() => {
    const timerId = window.setInterval(() => {
      const currentDate = getLocalDateKey();
      setToday((previousDate) => previousDate === currentDate ? previousDate : currentDate);
    }, 60_000);
    return () => window.clearInterval(timerId);
  }, []);

  useEffect(() => {
    const firestore = db;
    if (!firestore || !settingsReady || settings.attendanceTypes.length === 0) {
      setAttendanceRecords({});
      setRecordsReady(settingsReady);
      return;
    }

    setRecordsReady(false);
    setRecordsError("");
    setAttendanceRecords({});
    let failedListeners = 0;
    const settledListeners = new Set<string>();
    const listenerCount = settings.attendanceTypes.length;
    const markListenerSettled = (type: string, failed = false) => {
      if (settledListeners.has(type)) return;
      settledListeners.add(type);
      if (failed) failedListeners += 1;
      if (settledListeners.size >= listenerCount) setRecordsReady(failedListeners === 0);
    };

    const unsubscribers = settings.attendanceTypes.map((type) =>
      onSnapshot(
        doc(firestore, "attendance", getAttendanceRecordId(staffUid, today, type)),
        (snapshot) => {
          setAttendanceRecords((current) => {
            const next = { ...current };
            if (snapshot.exists()) {
              const data = snapshot.data();
              next[type] = {
                staffUid,
                staffName: typeof data.staffName === "string" ? data.staffName : staffName,
                date: today,
                type,
                latitude: typeof data.latitude === "number" ? data.latitude : 0,
                longitude: typeof data.longitude === "number" ? data.longitude : 0,
                distanceMeters: typeof data.distanceMeters === "number" ? data.distanceMeters : 0,
                createdAt: data.createdAt
              };
            } else {
              delete next[type];
            }
            return next;
          });
          markListenerSettled(type);
        },
        (snapshotError) => {
          setRecordsError(snapshotError.message);
          markListenerSettled(type, true);
        }
      )
    );

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [staffUid, staffName, settings.attendanceTypes.join("|"), today]);

  const distanceMeters = useMemo(() => {
    if (
      !position
      || settings.storeLatitude === null
      || settings.storeLongitude === null
    ) return null;
    return calculateDistanceMeters(
      position.latitude,
      position.longitude,
      settings.storeLatitude,
      settings.storeLongitude
    );
  }, [position, settings.storeLatitude, settings.storeLongitude]);

  const pendingTypes = settings.attendanceTypes.filter((type) => !attendanceRecords[type]);
  const withinRadius = distanceMeters !== null && distanceMeters <= settings.radiusMeters;

  async function submitAttendance(type: string): Promise<void> {
    const firestore = db;
    if (!firestore) throw new Error("Firebase belum dikonfigurasi.");
    if (!settings.attendanceTypes.includes(type)) throw new Error("Jenis presensi ini sudah tidak tersedia.");
    if (attendanceRecords[type]) throw new Error("Anda sudah mengirim jenis presensi ini hari ini.");
    if (settings.storeLatitude === null || settings.storeLongitude === null) {
      throw new Error("Lokasi toko belum diatur owner.");
    }
    if (!navigator.geolocation) throw new Error("Browser ini tidak mendukung Geolocation API.");

    const freshPosition = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        (locationError) => {
          reject(new Error(locationError.code === locationError.PERMISSION_DENIED
            ? "Izin lokasi ditolak. Aktifkan izin lokasi untuk mengirim presensi."
            : "Lokasi perangkat tidak dapat diperbarui. Coba lagi."));
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
      );
    });
    const latitude = freshPosition.coords.latitude;
    const longitude = freshPosition.coords.longitude;
    const freshDistance = calculateDistanceMeters(
      latitude,
      longitude,
      settings.storeLatitude,
      settings.storeLongitude
    );
    if (freshDistance > settings.radiusMeters) {
      setPosition({ latitude, longitude, accuracy: freshPosition.coords.accuracy });
      throw new Error(`Anda berada di luar area toko (${Math.round(freshDistance)} m dari toko).`);
    }

    const date = getLocalDateKey();
    const recordId = getAttendanceRecordId(staffUid, date, type);
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, "attendance", recordId), {
      staffUid,
      staffName,
      date,
      type,
      latitude,
      longitude,
      distanceMeters: Math.round(freshDistance),
      createdAt: serverTimestamp()
    });
    appendAuditEventToBatch(batch, firestore, {
      actorUid: staffUid,
      action: "created",
      entity: "attendance",
      entityId: recordId
    });
    await batch.commit();
    setPosition({ latitude, longitude, accuracy: freshPosition.coords.accuracy });
  }

  return {
    settings,
    settingsReady,
    settingsError,
    position,
    geolocationStatus,
    geolocationError,
    attendanceRecords,
    recordsReady,
    recordsError,
    pendingTypes,
    distanceMeters,
    withinRadius,
    submitAttendance
  };
}

export type AttendanceController = ReturnType<typeof useAttendance>;
