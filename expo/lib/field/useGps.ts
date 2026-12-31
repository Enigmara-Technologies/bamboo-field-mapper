import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { fixIsFresh } from "./rules";
import { Location, watchSatellites, type Satellites } from "./native";

export interface Fix {
  lat: number;
  lng: number;
  accuracyM: number | null;
  altitudeM: number | null;
  /** When the phone gave this position, on the phone's clock. */
  at: number;
}
export type GpsState = { status: "missing" | "ask" | "denied" | "finding" } | { status: "fix"; fix: Fix };

// One watch on the phone's position for the whole app: every screen that needs it reads the same fix.
let current: { gps: GpsState; satellites: Satellites | null } = { gps: { status: Location ? "finding" : "missing" }, satellites: null };
const listeners = new Set<() => void>();
let watching: { remove: () => void } | null = null;
let starting = false;
let stopSatellites: (() => void) | null = null;
let users = 0;
let ageCheck: ReturnType<typeof setInterval> | null = null;

/** An old position is never shown as "you are here": the screens wait for a new one. */
function forget() {
  if (current.gps.status === "fix") set({ gps: { status: "finding" } });
}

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
  set({ gps: { status: "finding" } });
  try {
    const sub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
      (p) =>
        set({
          gps: {
            status: "fix",
            fix: { lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy, altitudeM: p.coords.altitude, at: Date.now() },
          },
        }),
    );
    if (users > 0) {
      watching = sub;
      // Android only: how many satellites the phone is using. Stays null on iPhone, which does not tell apps.
      stopSatellites ??= watchSatellites((satellites) => set({ satellites }));
      // Phones report about once a second; when they stop (no signal, app was in the background), the last position is dropped.
      // A browser reports only when the position changes, so there the last one stays.
      if (Platform.OS !== "web") {
        ageCheck ??= setInterval(() => {
          if (current.gps.status === "fix" && !fixIsFresh(current.gps.fix.at, Date.now())) forget();
        }, 2000);
      }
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
  if (ageCheck) clearInterval(ageCheck);
  ageCheck = null;
  // Nobody is watching any more: whatever was last seen is old by the time a screen opens again.
  forget();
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
