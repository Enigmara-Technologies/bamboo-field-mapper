import { useEffect, useSyncExternalStore } from "react";

import { Location, watchSatellites, type Satellites } from "./native";

export interface Fix {
  lat: number;
  lng: number;
  accuracyM: number | null;
  altitudeM: number | null;
}
export type GpsState = { status: "missing" | "ask" | "denied" | "finding" } | { status: "fix"; fix: Fix };

// One watch on the phone's position for the whole app: every screen that needs it reads the same fix.
let current: { gps: GpsState; satellites: Satellites | null } = { gps: { status: Location ? "finding" : "missing" }, satellites: null };
const listeners = new Set<() => void>();
let watching: { remove: () => void } | null = null;
let starting = false;
let stopSatellites: (() => void) | null = null;
let users = 0;

function set(next: Partial<typeof current>) {
  current = { ...current, ...next };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const read = () => current;

async function watch() {
  if (!Location || watching || starting) return;
  starting = true;
  if (current.gps.status !== "fix") set({ gps: { status: "finding" } });
  try {
    const sub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
      (p) =>
        set({
          gps: {
            status: "fix",
            fix: { lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy, altitudeM: p.coords.altitude },
          },
        }),
    );
    if (users > 0) {
      watching = sub;
      // Android only: how many satellites the phone is using. Stays null on iPhone, which does not tell apps.
      stopSatellites ??= watchSatellites((satellites) => set({ satellites }));
    } else {
      sub.remove();
    }
  } catch {
    set({ gps: { status: "denied" } });
  } finally {
    starting = false;
  }
}

function stop() {
  watching?.remove();
  watching = null;
  stopSatellites?.();
  stopSatellites = null;
}

function turnOn() {
  if (!Location) return;
  Location.requestForegroundPermissionsAsync()
    .then((p) => (p.granted ? watch() : set({ gps: { status: "denied" } })))
    .catch(() => set({ gps: { status: "denied" } }));
}

/** The phone's own satellite position, as precise as it can give, updated about once a second. Needs no internet. */
export function useGps(): { gps: GpsState; turnOn: () => void; satellites: Satellites | null } {
  const { gps, satellites } = useSyncExternalStore(subscribe, read, read);

  useEffect(() => {
    if (!Location) return;
    users++;
    if (users === 1 && !watching) {
      Location.getForegroundPermissionsAsync()
        .then((p) => {
          if (!users) return;
          if (p.granted) watch();
          else set({ gps: { status: p.canAskAgain ? "ask" : "denied" } });
        })
        .catch(() => users && set({ gps: { status: "ask" } }));
    }
    return () => {
      users--;
      if (!users) stop();
    };
  }, []);

  return { gps, turnOn, satellites };
}
