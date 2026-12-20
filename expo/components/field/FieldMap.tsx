import type * as MapboxModule from "@rnmapbox/maps";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { cellAt, cellsAround } from "@/lib/field/h3";
import { Mapbox } from "@/lib/field/native";
import { latLngAt, metresFrom } from "@/lib/field/rules";
import { palette } from "@/lib/theme";

import { HexGrid } from "./HexGrid";

/** Close enough to see single planting cells: about 28 m of ground across a phone. */
const ZOOM = 20;
const RINGS = 14;
// Drawn over a photograph of the land, so these do not follow the light or dark appearance.
const LINE = palette.light.background;
const MARK = palette.dark.primary;
const DOT = palette.light.foreground;

interface Props {
  me: { lat: number; lng: number; accuracyM: number | null };
  selected: string;
  marked: Set<string>;
  onSelect: (cell: string) => void;
  label: string;
  /** True while the map keeps the farmer in the middle. */
  following: boolean;
  /** The farmer moved the map by hand. */
  onMoved: () => void;
}

/** The planting grid over the satellite picture of the land. Without the map engine, the plain grid alone. */
export function FieldMap(props: Props) {
  const { following: _following, onMoved: _onMoved, ...grid } = props;
  if (!Mapbox) return <HexGrid {...grid} />;
  return <SatelliteGrid {...props} mapbox={Mapbox} />;
}

const ring = (corners: [number, number][]) => {
  const points = corners.map(([lat, lng]) => [lng, lat]);
  return [[...points, points[0] as number[]]];
};
const polygon = (cell: string, corners: [number, number][]) => ({
  type: "Feature" as const,
  properties: { cell },
  geometry: { type: "Polygon" as const, coordinates: ring(corners) },
});
const collection = <T,>(features: T[]) => ({ type: "FeatureCollection" as const, features });

function SatelliteGrid({ me, selected, marked, onSelect, label, following, onMoved, mapbox }: Props & { mapbox: typeof MapboxModule }) {
  const { MapView, Camera, ShapeSource, FillLayer, LineLayer, CircleLayer, StyleURL } = mapbox;
  const camera = useRef<MapboxModule.Camera>(null);
  const wasFollowing = useRef(false);
  const [ready, setReady] = useState(false);
  const start = useRef([me.lng, me.lat]).current;
  // The grid is drawn around this point and redrawn only once the view has moved well away from it.
  const [anchor, setAnchor] = useState({ lat: me.lat, lng: me.lng });
  const reanchor = useCallback((lat: number, lng: number) => {
    setAnchor((a) => {
      const d = metresFrom(a, lat, lng);
      return Math.hypot(d.east, d.north) > 12 ? { lat, lng } : a;
    });
  }, []);

  useEffect(() => {
    if (following) {
      camera.current?.setCamera({
        centerCoordinate: [me.lng, me.lat],
        ...(wasFollowing.current ? {} : { zoomLevel: ZOOM }),
        animationDuration: 700,
        animationMode: "easeTo",
      });
      reanchor(me.lat, me.lng);
    }
    wasFollowing.current = following;
  }, [following, me.lat, me.lng, reanchor]);

  const cells = useMemo(() => cellsAround(cellAt(anchor.lat, anchor.lng), RINGS), [anchor]);
  const gridShape = useMemo(() => collection(cells.map((c) => polygon(c.cell, c.corners))), [cells]);
  const markedShape = useMemo(() => collection(cells.filter((c) => marked.has(c.cell)).map((c) => polygon(c.cell, c.corners))), [cells, marked]);
  const selectedShape = useMemo(() => {
    const own = cellsAround(selected, 0)[0];
    return collection(own ? [polygon(own.cell, own.corners)] : []);
  }, [selected]);
  const accuracyShape = useMemo(() => {
    const r = me.accuracyM ?? 0;
    if (r <= 0) return collection([]);
    const points = Array.from({ length: 41 }, (_, i) => {
      const a = (i / 40) * 2 * Math.PI;
      const p = latLngAt(me, r * Math.cos(a), r * Math.sin(a));
      return [p.lng, p.lat];
    });
    return collection([{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [points] } }]);
  }, [me]);
  const meShape = useMemo(
    () => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [me.lng, me.lat] } }),
    [me.lat, me.lng],
  );

  return (
    <View style={StyleSheet.absoluteFill} accessibilityLabel={label}>
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={StyleURL.Satellite}
        pitchEnabled={false}
        rotateEnabled={false}
        compassEnabled={false}
        scaleBarEnabled={false}
        onDidFinishLoadingStyle={() => setReady(true)}
        onPress={(feature) => {
          const [lng, lat] = feature.geometry.coordinates;
          if (typeof lat === "number" && typeof lng === "number") onSelect(cellAt(lat, lng));
        }}
        onCameraChanged={(state) => {
          if (state.gestures.isGestureActive) onMoved();
        }}
        onMapIdle={(state) => {
          const [lng, lat] = state.properties.center;
          if (typeof lat === "number" && typeof lng === "number") reanchor(lat, lng);
        }}
      >
        <Camera ref={camera} defaultSettings={{ centerCoordinate: start, zoomLevel: ZOOM }} maxZoomLevel={22} />
        <ShapeSource id="geode-grid" shape={gridShape}>
          <LineLayer id="geode-grid-lines" minZoomLevel={17.5} style={{ lineColor: LINE, lineOpacity: 0.6, lineWidth: 1 }} />
        </ShapeSource>
        <ShapeSource id="geode-marked" shape={markedShape}>
          <FillLayer id="geode-marked-fill" minZoomLevel={17.5} style={{ fillColor: MARK, fillOpacity: 0.6 }} />
          <LineLayer id="geode-marked-edge" minZoomLevel={17.5} style={{ lineColor: LINE, lineWidth: 2 }} />
        </ShapeSource>
        <ShapeSource id="geode-accuracy" shape={accuracyShape}>
          <FillLayer id="geode-accuracy-fill" style={{ fillColor: LINE, fillOpacity: 0.12 }} />
          <LineLayer id="geode-accuracy-edge" style={{ lineColor: LINE, lineOpacity: 0.7, lineWidth: 1 }} />
        </ShapeSource>
        <ShapeSource id="geode-selected" shape={selectedShape}>
          <FillLayer id="geode-selected-fill" style={{ fillColor: MARK, fillOpacity: 0.2 }} />
          <LineLayer id="geode-selected-edge" style={{ lineColor: LINE, lineWidth: 3.5, lineJoin: "round" }} />
        </ShapeSource>
        <ShapeSource id="geode-me" shape={meShape}>
          <CircleLayer id="geode-me-dot" style={{ circleRadius: 7, circleColor: DOT, circleStrokeColor: LINE, circleStrokeWidth: 3 }} />
        </ShapeSource>
      </MapView>
      {/* Until the satellite picture is there (or when there is none for this place and no internet), the plain grid keeps working. */}
      {ready ? null : (
        <View style={StyleSheet.absoluteFill} className="bg-background">
          <HexGrid me={me} selected={selected} marked={marked} onSelect={onSelect} label={label} />
        </View>
      )}
    </View>
  );
}
