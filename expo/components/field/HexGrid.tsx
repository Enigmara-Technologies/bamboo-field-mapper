import { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import Svg, { Circle, G, Line, Polygon, Text as SvgText } from "react-native-svg";

import { cellAt, cellCentre, cellsAround, geodeCellAt, type BambooIndex } from "@/lib/field/h3";
import { latLngAt, metresFrom } from "@/lib/field/rules";
import { useThemeColors } from "@/lib/theme";

/** Metres of ground shown across the width of the screen: a cell is about 3 m, so roughly seven cells. */
const METRES_ACROSS = 21;

interface Props {
  me: { lat: number; lng: number; accuracyM: number | null };
  selected: string;
  /** Every bamboo the phone knows of, and the distance bamboo must keep. */
  bamboo: BambooIndex;
  minSpacingM: number;
  onSelect: (cell: string) => void;
  label: string;
}

/** The Geode grid and the bamboo drawn around the farmer, north up, with the farmer at the centre. No map or internet needed. */
export function HexGrid({ me, selected, bamboo, minSpacingM, onSelect, label }: Props) {
  const c = useThemeColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const box = useRef<ViewInstance>(null);
  const scale = size.width / METRES_ACROSS;
  const anchor = geodeCellAt(me.lat, me.lng);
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

  // Bamboo in and just outside the view, and the chosen planting point, placed like the grid.
  const marks = useMemo(() => {
    if (!grid) return null;
    const reach = (size.height / 2 / scale) * 1.3 + minSpacingM;
    const at = (lat: number, lng: number) => {
      const m = metresFrom(grid.origin, lat, lng);
      return { x: m.east * scale, y: -m.north * scale };
    };
    const own = cellsAround(selected, 0)[0];
    return {
      bamboo: bamboo.near(grid.origin.lat, grid.origin.lng, reach).map((b) => ({ cell: b.cell, mine: b.mine, ...at(b.lat, b.lng) })),
      selected: own
        ? own.corners.map(([lat, lng]) => { const p = at(lat, lng); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ")
        : "",
    };
  }, [grid, bamboo, selected, minSpacingM, scale, size.height]);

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
            {grid.cells.map(({ cell, points }) => (
              <Polygon key={cell} points={points} fill="none" stroke={c.foreground} strokeOpacity={0.3} strokeWidth={1} />
            ))}
            {/* Around every bamboo: the ground that must stay clear, and on its edge the line where the next bamboo goes. */}
            {marks?.bamboo.map((b) => (
              <Circle key={`clear-${b.cell}`} cx={b.x} cy={b.y} r={minSpacingM * scale} fill={c.destructive} fillOpacity={0.13} />
            ))}
            {marks?.bamboo.map((b) => (
              <Circle key={`edge-${b.cell}`} cx={b.x} cy={b.y} r={minSpacingM * scale} fill="none" stroke={c.primary} strokeWidth={2} strokeDasharray="6 5" />
            ))}
            {/* Own bamboo green, another farmer's red. */}
            {marks?.bamboo.map((b) => (
              <Circle key={`dot-${b.cell}`} cx={b.x} cy={b.y} r={Math.max(8, 0.55 * scale)} fill={b.mine ? c.primary : c.destructive} stroke={c.background} strokeWidth={2.5} />
            ))}
            {marks?.selected ? (
              <Polygon
                points={marks.selected}
                fill={c.primary}
                fillOpacity={bamboo.mine.has(selected) ? 0 : 0.3}
                stroke={c.foreground}
                strokeWidth={3}
                strokeLinejoin="round"
              />
            ) : null}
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
