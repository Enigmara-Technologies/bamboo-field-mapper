import type * as MapboxModule from "@rnmapbox/maps";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from "react-native-svg";

import { fromLocal, midpoints, toLocal, type LatLng, type XY } from "@/lib/field/areas";
import { Mapbox } from "@/lib/field/native";
import { latLngAt } from "@/lib/field/rules";
import { symbolProps } from "@/lib/symbols";
import { palette, useThemeColors } from "@/lib/theme";

export interface AreaMapProps {
  me: (LatLng & { accuracyM: number | null }) | null;
  /** The outline being drawn, corner by corner. */
  corners: LatLng[];
  /** The corner being moved, if any. */
  selected: number | null;
  /** Where the app placed bamboo inside the outline. */
  clumps: LatLng[];
  /** The farmer's other plots, for orientation. */
  others: LatLng[][];
  /** The outline cannot be a plot as it is. */
  wrong: boolean;
  /** Changes whenever the view should move to show the whole outline. */
  fit: number;
  label: string;
  zoomInLabel: string;
  zoomOutLabel: string;
  /** A tap on the land, with how far around it a corner counts as hit. */
  onTap: (p: LatLng, reachM: number) => void;
  /** The chosen corner was dragged to a new place. */
  onDrag: (p: LatLng) => void;
}

/** Fingers are wide: a corner counts as touched within this many points of it. */
const REACH_PX = 26;

/** The outline over the satellite picture of the land. Without the map engine, or until the picture is there, a plain drawing to scale. */
export function AreaMap(props: AreaMapProps) {
  if (!Mapbox) return <PlainArea {...props} />;
  return <SatelliteArea {...props} mapbox={Mapbox} />;
}

const NICE = [5, 10, 20, 50, 100, 200, 500, 1000, 2000];

function PlainArea({ me, corners, selected, clumps, others, wrong, fit, label, zoomInLabel, zoomOutLabel, onTap, onDrag }: AreaMapProps) {
  const c = useThemeColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Everything is drawn in metres from one fixed point, so moving the view never recomputes the land.
  const origin = useRef<LatLng>(corners[0] ?? me ?? { lat: 0, lng: 0 }).current;
  const [view, setView] = useState({ x: 0, y: 0, mPerPx: 1 });
  const [drag, setDrag] = useState<XY | null>(null);

  const local = useMemo(() => corners.map((p) => toLocal(origin, p)), [corners, origin]);
  const dots = useMemo(() => clumps.map((p) => toLocal(origin, p)), [clumps, origin]);
  const otherLocal = useMemo(() => others.map((o) => o.map((p) => toLocal(origin, p))), [others, origin]);
  const mids = useMemo(() => midpoints(corners).map((p) => toLocal(origin, p)), [corners, origin]);

  const fitted = useRef(-1);
  useEffect(() => {
    if (!size.width || fitted.current === fit) return;
    fitted.current = fit;
    if (local.length >= 2) {
      const xs = local.map((p) => p.x);
      const ys = local.map((p) => p.y);
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      setView({
        x: (Math.max(...xs) + Math.min(...xs)) / 2,
        y: (Math.max(...ys) + Math.min(...ys)) / 2,
        mPerPx: Math.max(0.05, w / (size.width * 0.7), h / (size.height * 0.6)),
      });
    } else {
      const at = toLocal(origin, corners[0] ?? me ?? origin);
      setView({ x: at.x, y: at.y, mPerPx: 250 / size.width });
    }
    // Only when asked to show the whole outline, not on every corner or step.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, size.width]);

  const cx = size.width / 2;
  const cy = size.height / 2;
  const screen = (m: XY) => ({ x: cx + (m.x - view.x) / view.mPerPx, y: cy - (m.y - view.y) / view.mPerPx });
  const ground = (x: number, y: number) => fromLocal(origin, view.x + (x - cx) * view.mPerPx, view.y - (y - cy) * view.mPerPx);

  // The gestures read the newest values through this, whichever render made them.
  const live = useRef({ screen, ground, selected, local, view, onTap, onDrag });
  live.current = { screen, ground, selected, local, view, onTap, onDrag };
  const dragging = useRef(false);
  const dragAt = useRef<XY | null>(null);

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 6,
    onBegin: (e) => {
      const { selected: at, local: pts, screen: toScreen } = live.current;
      const corner = at != null ? pts[at] : null;
      const s = corner ? toScreen(corner) : null;
      dragging.current = s != null && Math.hypot(s.x - e.x, s.y - e.y) <= REACH_PX * 1.4;
    },
    onUpdate: (e) => {
      if (dragging.current) {
        dragAt.current = { x: e.x, y: e.y };
        setDrag(dragAt.current);
      } else {
        setView((v) => ({ ...v, x: v.x - e.changeX * v.mPerPx, y: v.y + e.changeY * v.mPerPx }));
      }
    },
    onFinalize: () => {
      const at = dragAt.current;
      if (dragging.current && at) live.current.onDrag(live.current.ground(at.x, at.y));
      dragging.current = false;
      dragAt.current = null;
      setDrag(null);
    },
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: (e) => setView((v) => ({ ...v, mPerPx: Math.min(40, Math.max(0.03, v.mPerPx / (e.scaleChange || 1))) })),
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 12,
    onActivate: (e) => live.current.onTap(live.current.ground(e.x, e.y), REACH_PX * live.current.view.mPerPx),
  });
  const gesture = useSimultaneousGestures(pan, pinch, tap);
  const zoom = (by: number) => setView((v) => ({ ...v, mPerPx: Math.min(40, Math.max(0.03, v.mPerPx * by)) }));

  const shown = local.map((p, i) => (drag && i === selected ? drag : screen(p)));
  const line = shown.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const stroke = wrong ? c.destructive : c.primary;
  // Single clumps are drawn only while they can be told apart.
  const dotR = Math.min(7, Math.max(2, 1.3 / view.mPerPx));
  const visible = view.mPerPx <= 1.6
    ? dots.map(screen).filter((p) => p.x > -8 && p.y > -8 && p.x < size.width + 8 && p.y < size.height + 8)
    : [];
  const meAt = me ? screen(toLocal(origin, me)) : null;
  const bar = NICE.filter((n) => n / view.mPerPx <= size.width * 0.35).pop() ?? 5;

  return (
    <View style={StyleSheet.absoluteFill} className="bg-background" onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <GestureDetector gesture={gesture}>
        <View testID="area-map" accessibilityLabel={label} style={StyleSheet.absoluteFill}>
          {size.width ? (
            <Svg width={size.width} height={size.height}>
              {otherLocal.map((o, i) => (
                <Polygon key={i} points={o.map(screen).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} fill={c.foreground} fillOpacity={0.06} stroke={c.foreground} strokeOpacity={0.4} strokeWidth={1.5} strokeDasharray="6 5" />
              ))}
              {shown.length >= 3 ? (
                <Polygon points={line} fill={stroke} fillOpacity={visible.length || wrong ? 0.12 : 0.3} stroke={stroke} strokeWidth={3} strokeLinejoin="round" />
              ) : shown.length === 2 ? (
                <Polyline points={line} fill="none" stroke={stroke} strokeWidth={3} />
              ) : null}
              {visible.length <= 4000 && !drag ? visible.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={dotR} fill={c.primary} />) : null}
              {drag ? null : mids.map(screen).map((p, i) => (
                <Circle key={`m${i}`} cx={p.x} cy={p.y} r={7} fill={c.background} stroke={c.foreground} strokeOpacity={0.6} strokeWidth={1.5} />
              ))}
              {shown.map((p, i) => (
                <Circle key={`c${i}`} cx={p.x} cy={p.y} r={i === selected ? 17 : 10} fill={i === selected ? stroke : c.background} stroke={i === selected ? c.background : stroke} strokeWidth={i === selected ? 4 : 3.5} />
              ))}
              {meAt ? (
                <>
                  {me?.accuracyM != null ? <Circle cx={meAt.x} cy={meAt.y} r={Math.max(9, me.accuracyM / view.mPerPx)} fill={c.foreground} fillOpacity={0.06} stroke={c.foreground} strokeOpacity={0.3} strokeWidth={1} /> : null}
                  <Circle cx={meAt.x} cy={meAt.y} r={9} fill={c.background} />
                  <Circle cx={meAt.x} cy={meAt.y} r={6} fill={c.foreground} />
                </>
              ) : null}
              <Line x1={20} y1={size.height - 14} x2={20 + bar / view.mPerPx} y2={size.height - 14} stroke={c.foreground} strokeWidth={2} />
              <Line x1={20} y1={size.height - 19} x2={20} y2={size.height - 9} stroke={c.foreground} strokeWidth={2} />
              <Line x1={20 + bar / view.mPerPx} y1={size.height - 19} x2={20 + bar / view.mPerPx} y2={size.height - 9} stroke={c.foreground} strokeWidth={2} />
              <SvgText x={28 + bar / view.mPerPx} y={size.height - 9} fill={c.foreground} fontSize={13} fontWeight="600">
                {bar >= 1000 ? `${bar / 1000} km` : `${bar} m`}
              </SvgText>
            </Svg>
          ) : null}
        </View>
      </GestureDetector>
      <View pointerEvents="box-none" className="absolute bottom-inset right-inset gap-stack">
        {([["plus", zoomInLabel, 1 / 1.6], ["minus", zoomOutLabel, 1.6]] as const).map(([icon, name, by]) => (
          <Pressable key={icon} accessibilityRole="button" accessibilityLabel={name} onPress={() => zoom(by)} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-control border border-border bg-background active:opacity-70">
            <SymbolView {...symbolProps(icon)} size={22} tintColor={c.foreground} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// Drawn over a photograph of the land, so these do not follow the light or dark appearance.
const LINE = palette.light.background;
const MARK = palette.dark.primary;
const DOT = palette.light.foreground;
const BLOCKED = palette.dark.destructive;

const collection = <T,>(features: T[]) => ({ type: "FeatureCollection" as const, features });
const point = (p: LatLng) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] } });
const closed = (ring: LatLng[]) => [...ring, ring[0]].map((p) => [p.lng, p.lat]);

function SatelliteArea(props: AreaMapProps & { mapbox: typeof MapboxModule }) {
  const { me, corners, selected, clumps, others, wrong, fit, label, onTap, onDrag, mapbox } = props;
  const { MapView, Camera, ShapeSource, FillLayer, LineLayer, CircleLayer, PointAnnotation, StyleURL } = mapbox;
  const camera = useRef<MapboxModule.Camera>(null);
  const [ready, setReady] = useState(false);
  const start = useRef(corners[0] ?? me ?? { lat: 0, lng: 0 }).current;
  const zoom = useRef(17.5);

  useEffect(() => {
    if (!ready) return;
    if (corners.length >= 2) {
      const lats = corners.map((p) => p.lat);
      const lngs = corners.map((p) => p.lng);
      camera.current?.fitBounds([Math.max(...lngs), Math.max(...lats)], [Math.min(...lngs), Math.min(...lats)], 90, 600);
    } else {
      const at = corners[0] ?? me;
      if (at) camera.current?.setCamera({ centerCoordinate: [at.lng, at.lat], zoomLevel: 17.5, animationDuration: 600, animationMode: "easeTo" });
    }
    // Only when asked to show the whole outline, not on every corner or step.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, ready]);

  const otherShape = useMemo(
    () => collection(others.filter((o) => o.length >= 3).map((o) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: closed(o) } }))),
    [others],
  );
  const fillShape = useMemo(
    () => collection(corners.length >= 3 ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [closed(corners)] } }] : []),
    [corners],
  );
  const edgeShape = useMemo(
    () =>
      collection(
        corners.length >= 2
          ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: corners.length >= 3 ? closed(corners) : corners.map((p) => [p.lng, p.lat]) } }]
          : [],
      ),
    [corners],
  );
  const clumpShape = useMemo(() => collection(clumps.map(point)), [clumps]);
  const midShape = useMemo(() => collection(midpoints(corners).map(point)), [corners]);
  const cornerShape = useMemo(() => collection(corners.map(point)), [corners]);
  const meShape = useMemo(() => collection(me ? [point(me)] : []), [me]);
  const accuracyShape = useMemo(() => {
    const r = me?.accuracyM ?? 0;
    if (!me || r <= 0) return collection([]);
    const ring = Array.from({ length: 49 }, (_, i) => {
      const a = (i / 48) * 2 * Math.PI;
      const p = latLngAt(me, r * Math.cos(a), r * Math.sin(a));
      return [p.lng, p.lat];
    });
    return collection([{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [ring] } }]);
  }, [me]);
  const colour = wrong ? BLOCKED : MARK;
  const chosen = selected != null ? corners[selected] : null;

  return (
    <View style={StyleSheet.absoluteFill} accessibilityLabel={label}>
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={StyleURL.SatelliteStreet}
        pitchEnabled={false}
        rotateEnabled={false}
        compassEnabled={false}
        scaleBarEnabled
        onDidFinishLoadingStyle={() => setReady(true)}
        onCameraChanged={(state) => {
          if (typeof state.properties.zoom === "number") zoom.current = state.properties.zoom;
        }}
        onPress={(feature) => {
          const [lng, lat] = feature.geometry.coordinates;
          if (typeof lat !== "number" || typeof lng !== "number") return;
          // Metres of ground under one point of screen at this zoom, to turn the finger's width into metres.
          const mPerPx = (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom.current;
          onTap({ lat, lng }, REACH_PX * mPerPx);
        }}
      >
        <Camera ref={camera} defaultSettings={{ centerCoordinate: [start.lng, start.lat], zoomLevel: 17.5 }} maxZoomLevel={22} />
        <ShapeSource id="plot-others" shape={otherShape}>
          <LineLayer id="plot-others-edge" style={{ lineColor: LINE, lineOpacity: 0.7, lineWidth: 1.5, lineDasharray: [2, 2] }} />
        </ShapeSource>
        <ShapeSource id="plot-fill" shape={fillShape}>
          <FillLayer id="plot-fill-ground" style={{ fillColor: colour, fillOpacity: 0.22 }} />
        </ShapeSource>
        <ShapeSource id="plot-edge" shape={edgeShape}>
          <LineLayer id="plot-edge-line" style={{ lineColor: colour, lineWidth: 3.5, lineJoin: "round" }} />
        </ShapeSource>
        <ShapeSource id="plot-clumps" shape={clumpShape}>
          <CircleLayer
            id="plot-clump-dots"
            minZoomLevel={15.5}
            style={{ circleRadius: ["interpolate", ["linear"], ["zoom"], 15.5, 1, 18, 2.5, 21, 7], circleColor: MARK, circleStrokeColor: LINE, circleStrokeWidth: ["interpolate", ["linear"], ["zoom"], 17, 0, 20, 1.5] }}
          />
        </ShapeSource>
        <ShapeSource id="plot-mids" shape={midShape}>
          <CircleLayer id="plot-mid-dots" style={{ circleRadius: 7, circleColor: LINE, circleOpacity: 0.85, circleStrokeColor: DOT, circleStrokeWidth: 1.5 }} />
        </ShapeSource>
        <ShapeSource id="plot-corners" shape={cornerShape}>
          <CircleLayer id="plot-corner-dots" style={{ circleRadius: 10, circleColor: LINE, circleStrokeColor: colour, circleStrokeWidth: 4 }} />
        </ShapeSource>
        <ShapeSource id="plot-accuracy" shape={accuracyShape}>
          <FillLayer id="plot-accuracy-fill" style={{ fillColor: LINE, fillOpacity: 0.12 }} />
        </ShapeSource>
        <ShapeSource id="plot-me" shape={meShape}>
          <CircleLayer id="plot-me-dot" style={{ circleRadius: 7, circleColor: DOT, circleStrokeColor: LINE, circleStrokeWidth: 3 }} />
        </ShapeSource>
        {chosen && selected != null ? (
          // The chosen corner is a handle the farmer can drag; tapping the map moves it too.
          <PointAnnotation
            key={`corner-${selected}-${chosen.lat}-${chosen.lng}`}
            id={`plot-corner-${selected}`}
            coordinate={[chosen.lng, chosen.lat]}
            draggable
            onDragEnd={(feature) => {
              const [lng, lat] = feature.geometry.coordinates;
              if (typeof lat === "number" && typeof lng === "number") onDrag({ lat, lng });
            }}
          >
            <View collapsable={false} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colour, borderWidth: 4, borderColor: LINE }} />
          </PointAnnotation>
        ) : null}
      </MapView>
      {/* Until the satellite picture is there (or when there is none for this place and no internet), the plain drawing keeps working. */}
      {ready ? null : (
        <View style={StyleSheet.absoluteFill}>
          <PlainArea {...props} />
        </View>
      )}
    </View>
  );
}
