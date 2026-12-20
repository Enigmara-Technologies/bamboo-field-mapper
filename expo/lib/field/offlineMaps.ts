import { useSyncExternalStore } from "react";

import { Mapbox } from "./native";
import { offlineMapPlan } from "./rules";

/** A satellite map saved on the phone so the land can be seen with no internet. */
export interface SavedMap {
  name: string;
  lat: number;
  lng: number;
  radiusKm: number;
  createdAt: number;
  percent: number;
  failed: boolean;
}

const PREFIX = "bst-map-";
let maps: SavedMap[] = [];
const listeners = new Set<() => void>();

function set(next: SavedMap[]) {
  maps = [...next].sort((a, b) => b.createdAt - a.createdAt);
  listeners.forEach((l) => l());
}
function patch(name: string, change: Partial<SavedMap>) {
  set(maps.map((m) => (m.name === name ? { ...m, ...change } : m)));
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const get = () => maps;
export function useSavedMaps(): SavedMap[] {
  return useSyncExternalStore(subscribe, get, get);
}

const onProgress = (_pack: unknown, status: { name: string; percentage: number | null }) => {
  if (status.percentage == null) return;
  patch(status.name, { percent: Math.min(100, Math.floor(status.percentage)), failed: false });
};
const onError = (_pack: unknown, error: { name: string }) => patch(error.name, { failed: true });

/** Read the maps already on the phone and carry on with any download that was interrupted. */
export async function loadMaps(): Promise<void> {
  if (!Mapbox) return;
  try {
    const packs = await Mapbox.offlineManager.getPacks();
    const found: SavedMap[] = [];
    for (const pack of packs) {
      const meta = (pack.metadata ?? {}) as Partial<SavedMap>;
      const name = meta.name;
      if (typeof name !== "string" || !name.startsWith(PREFIX)) continue;
      let percent = 0;
      try {
        percent = Math.min(100, Math.floor((await pack.status()).percentage));
      } catch {
        // Shown as not finished.
      }
      found.push({ name, lat: Number(meta.lat), lng: Number(meta.lng), radiusKm: Number(meta.radiusKm), createdAt: Number(meta.createdAt) || 0, percent, failed: false });
      if (percent < 100) {
        Mapbox.offlineManager.subscribe(name, onProgress, onError).catch(() => {});
        pack.resume().catch(() => {});
      }
    }
    const starting = maps.filter((m) => !found.some((f) => f.name === m.name) && m.percent < 100 && !m.failed);
    set([...found, ...starting]);
  } catch {
    // The list stays as it was.
  }
}

/** Start saving the satellite map around a point. Resolves once the download has started; progress arrives in the list. */
export async function saveMap(lat: number, lng: number, radiusKm: number): Promise<void> {
  if (!Mapbox) throw new Error("map engine missing");
  const plan = offlineMapPlan(lat, lng, radiusKm);
  const createdAt = Date.now();
  const name = `${PREFIX}${createdAt}`;
  set([...maps, { name, lat, lng, radiusKm: plan.radiusKm, createdAt, percent: 0, failed: false }]);
  try {
    await Mapbox.offlineManager.createPack(
      {
        name,
        styleURL: Mapbox.StyleURL.Satellite,
        bounds: [
          [plan.ne.lng, plan.ne.lat],
          [plan.sw.lng, plan.sw.lat],
        ],
        minZoom: plan.minZoom,
        maxZoom: plan.maxZoom,
        metadata: { lat, lng, radiusKm: plan.radiusKm, createdAt },
      },
      onProgress,
      onError,
    );
  } catch (e) {
    set(maps.filter((m) => m.name !== name));
    throw e;
  }
}

/** Remove a saved map. Only called after the two confirmations. */
export async function deleteMap(name: string): Promise<void> {
  if (!Mapbox) return;
  await Mapbox.offlineManager.deletePack(name);
  set(maps.filter((m) => m.name !== name));
}
