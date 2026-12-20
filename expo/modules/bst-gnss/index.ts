import { requireOptionalNativeModule } from "expo";

export interface Satellites {
  /** Satellites the phone is using for its position right now. */
  used: number;
  /** Satellites the phone can hear. */
  visible: number;
}

type NativeGnss = {
  start(): boolean;
  stop(): boolean;
  addListener(event: "onSatellites", listener: (event: Satellites) => void): { remove(): void };
};

// Android only: iPhones do not tell apps how many satellites they use. Null wherever the app has no such module.
const native = requireOptionalNativeModule<NativeGnss>("BstGnss");

export const satellitesAvailable = native != null;

/** Call once the location permission is granted. Returns a function that stops the reports. */
export function watchSatellites(listener: (s: Satellites) => void): () => void {
  if (!native) return () => {};
  try {
    const sub = native.addListener("onSatellites", listener);
    native.start();
    return () => {
      sub.remove();
      try {
        native.stop();
      } catch {
        // Already stopped.
      }
    };
  } catch {
    return () => {};
  }
}
