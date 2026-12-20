import { useCallback, useEffect, useRef, useState } from "react";

import { Location, watchSatellites, type Satellites } from "./native";

export interface Fix {
  lat: number;
  lng: number;
  accuracyM: number | null;
  altitudeM: number | null;
}
export type GpsState = { status: "missing" | "ask" | "denied" | "finding" } | { status: "fix"; fix: Fix };

/** The phone's own satellite position, as precise as it can give, updated about once a second. Needs no internet. */
export function useGps(): { gps: GpsState; turnOn: () => void; satellites: Satellites | null } {
  const [gps, setGps] = useState<GpsState>({ status: Location ? "finding" : "missing" });
  const watching = useRef<{ remove: () => void } | null>(null);
  // Android only: how many satellites the phone is using. Stays null on iPhone, which does not tell apps.
  const [satellites, setSatellites] = useState<Satellites | null>(null);
  const stopSatellites = useRef<(() => void) | null>(null);

  const watch = useCallback(async () => {
    if (!Location || watching.current) return;
    setGps((g) => (g.status === "fix" ? g : { status: "finding" }));
    try {
      watching.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
        (p) =>
          setGps({
            status: "fix",
            fix: { lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy, altitudeM: p.coords.altitude },
          }),
      );
      stopSatellites.current ??= watchSatellites(setSatellites);
    } catch {
      setGps({ status: "denied" });
    }
  }, []);

  useEffect(() => {
    if (!Location) return;
    let alive = true;
    Location.getForegroundPermissionsAsync()
      .then((p) => {
        if (!alive) return;
        if (p.granted) watch();
        else setGps({ status: p.canAskAgain ? "ask" : "denied" });
      })
      .catch(() => alive && setGps({ status: "ask" }));
    return () => {
      alive = false;
      watching.current?.remove();
      watching.current = null;
      stopSatellites.current?.();
      stopSatellites.current = null;
    };
  }, [watch]);

  const turnOn = useCallback(() => {
    if (!Location) return;
    Location.requestForegroundPermissionsAsync()
      .then((p) => (p.granted ? watch() : setGps({ status: "denied" })))
      .catch(() => setGps({ status: "denied" }));
  }, [watch]);

  return { gps, turnOn, satellites };
}
