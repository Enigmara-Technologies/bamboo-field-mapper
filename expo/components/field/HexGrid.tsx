import { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import Svg, { Circle, G, Line, Polygon, Text as SvgText } from "react-native-svg";

import { cellAt, cellCentre, cellsAround, cellStates } from "@/lib/field/h3";
import { latLngAt, metresFrom } from "@/lib/field/rules";
import { useThemeColors } from "@/lib/theme";

/** Metres of ground shown across the width of the screen: a cell is about 3 m, so roughly seven cells. */
const METRES_ACROSS = 21;

interface Props {
  me: { lat: number; lng: number; accuracyM: number | null };
  selected: string;
  marked: Set<string>;
  /** Cells registered by any farmer, and the distance bamboo must keep. */
  taken: Set<string>;
  minSpacingM: number;
  onSelect: (cell: string) => void;
  label: string;
}

/** The Geode planting grid drawn around the farmer, north up, with the farmer at the centre. No map or internet needed. */
export function HexGrid({ me, selected, marked, taken, minSpacingM, onSelect, label }: Props) {
  const c = useThemeColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const box = useRef<ViewInstance>(null);
  const scale = size.width / METRES_ACROSS;
  const anchor = cellAt(me.lat, me.lng);
  // Enough rings of cells to cover the taller side of the screen.
  const rings = size.height ? Math.min(14, Math.ceil(size.height / 2 / scale / 2) + 2) : 0;

  const grid = useMemo(() => {
    if (!rings) return null;
    const origin = cellCentre(anchor);
    const cells = cellsAround(anchor, rings).map(({ cell, corners }) => ({
      cell,
      points: corners
        .map(([lat, lng]) => {
          const m = metresFrom(origin, lat, lng);
          return `${(m.east * scale).toFixed(1)},${(-m.north * scale).toFixed(1)}`;
        })
        .join(" "),
    }));
    return { origin, cells };
  }, [anchor, rings, scale]);

  const states = useMemo(
    () => (grid ? cellStates(grid.cells.map((g) => g.cell), marked, taken, minSpacingM) : new Map<string, never>()),
    [grid, marked, taken, minSpacingM],
  );

  const cx = size.width / 2;
  const cy = size.height / 2;
  const offset = grid ? metresFrom(grid.origin, me.lat, me.lng) : { east: 0, north: 0 };
  const tx = cx - offset.east * scale;
  const ty = cy + offset.north * scale;

  return (
    <View
      ref={box}
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {grid ? (
        <Svg width={size.width} height={size.height}>
          <G transform={`translate(${tx.toFixed(1)}, ${ty.toFixed(1)})`}>
            {grid.cells.map(({ cell, points }) => {
              const state = states.get(cell);
              // Own bamboo solid green, another farmer's solid red, cells too close to a bamboo faint red.
              return state === "mine" ? (
                <Polygon key={cell} points={points} fill={c.primary} stroke={c.background} strokeWidth={2} />
              ) : state === "taken" ? (
                <Polygon key={cell} points={points} fill={c.destructive} stroke={c.background} strokeWidth={2} />
              ) : state === "tooClose" ? (
                <Polygon key={cell} points={points} fill={c.destructive} fillOpacity={0.16} stroke={c.foreground} strokeOpacity={0.34} strokeWidth={1} />
              ) : (
                <Polygon key={cell} points={points} fill="none" stroke={c.foreground} strokeOpacity={0.34} strokeWidth={1} />
              );
            })}
            {/* The cells at the right distance for the next bamboo. */}
            {grid.cells
              .filter(({ cell }) => states.get(cell) === "next")
              .map(({ cell, points }) => (
                <Polygon key={`next-${cell}`} points={points} fill={c.primary} fillOpacity={0.14} stroke={c.primary} strokeWidth={2} strokeDasharray="5 4" />
              ))}
            {grid.cells
              .filter(({ cell }) => cell === selected)
              .map(({ cell, points }) => (
                <Polygon
                  key={`sel-${cell}`}
                  points={points}
                  fill={c.primary}
                  fillOpacity={marked.has(cell) ? 0 : 0.16}
                  stroke={c.foreground}
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                />
              ))}
          </G>
          {me.accuracyM != null ? (
            <Circle cx={cx} cy={cy} r={Math.max(9, me.accuracyM * scale)} fill={c.foreground} fillOpacity={0.06} stroke={c.foreground} strokeOpacity={0.3} strokeWidth={1} />
          ) : null}
          <Circle cx={cx} cy={cy} r={9} fill={c.background} />
          <Circle cx={cx} cy={cy} r={6} fill={c.foreground} />
          {/* Scale bar: five metres on the ground. */}
          <Line x1={20} y1={size.height - 14} x2={20 + 5 * scale} y2={size.height - 14} stroke={c.foreground} strokeWidth={2} />
          <Line x1={20} y1={size.height - 19} x2={20} y2={size.height - 9} stroke={c.foreground} strokeWidth={2} />
          <Line x1={20 + 5 * scale} y1={size.height - 19} x2={20 + 5 * scale} y2={size.height - 9} stroke={c.foreground} strokeWidth={2} />
          <SvgText x={28 + 5 * scale} y={size.height - 9} fill={c.foreground} fontSize={13} fontWeight="600">
            5 m
          </SvgText>
        </Svg>
      ) : null}
      <Pressable
        accessibilityLabel={label}
        style={StyleSheet.absoluteFill}
        onPress={(e) => {
          if (!scale) return;
          // Measured from the screen position: the in-view position is not reported on every platform.
          const { pageX, pageY } = e.nativeEvent;
          box.current?.measureInWindow((left, top) => {
            const east = (pageX - left - cx) / scale;
            const north = -(pageY - top - cy) / scale;
            if (!Number.isFinite(east) || !Number.isFinite(north)) return;
            const p = latLngAt(me, east, north);
            onSelect(cellAt(p.lat, p.lng));
          });
        }}
      />
    </View>
  );
}
