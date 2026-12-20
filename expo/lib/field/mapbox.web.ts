import type * as MapboxModule from "@rnmapbox/maps";

// The browser build has no native map engine: screens fall back to the plain grid.
export const Mapbox: typeof MapboxModule | null = null;
