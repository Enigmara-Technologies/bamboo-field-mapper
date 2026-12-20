import type * as MapboxModule from "@rnmapbox/maps";
import { NativeModules } from "react-native";

import { MAPBOX_PUBLIC_TOKEN } from "./mapToken";

// Loaded only where the installed app has the map engine, so a missing module shows the plain grid instead of closing the app.
export const Mapbox: typeof MapboxModule | null = NativeModules.RNMBXModule != null ? require("@rnmapbox/maps") : null;

if (Mapbox) {
  Mapbox.setAccessToken(MAPBOX_PUBLIC_TOKEN).catch(() => {});
  Mapbox.setTelemetryEnabled(false);
}
