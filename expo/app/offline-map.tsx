import type * as MapboxModule from "@rnmapbox/maps";
import { Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { ConfirmDelete } from "@/components/field/ConfirmDelete";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { Mapbox } from "@/lib/field/native";
import { deleteMap, loadMaps, saveMap, useSavedMaps, type SavedMap } from "@/lib/field/offlineMaps";
import { latLngAt, OFFLINE_RADII_KM, offlineMapPlan } from "@/lib/field/rules";
import { useGps } from "@/lib/field/useGps";
import { success, tick } from "@/lib/haptics";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { palette, useThemeColors } from "@/lib/theme";

// Where the map opens before the phone knows its position: the middle of the Philippines.
const START = { lat: 12.8, lng: 121.8 };
const LINE = palette.light.background;

export default function OfflineMapScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { height } = useWindowDimensions();
  const maps = useSavedMaps();
  const { gps } = useGps();
  const fix = gps.status === "fix" ? gps.fix : null;
  const camera = useRef<MapboxModule.Camera>(null);
  const moved = useRef(false);
  const [centre, setCentre] = useState(START);
  const [radiusKm, setRadiusKm] = useState<number>(OFFLINE_RADII_KM[0]);
  const [starting, setStarting] = useState(false);
  const [target, setTarget] = useState<SavedMap | null>(null);

  useEffect(() => {
    loadMaps();
  }, []);

  const plan = useMemo(() => offlineMapPlan(centre.lat, centre.lng, radiusKm), [centre, radiusKm]);
  const frame = (at: { lat: number; lng: number }, km: number) => {
    const p = offlineMapPlan(at.lat, at.lng, km);
    camera.current?.fitBounds([p.ne.lng, p.ne.lat], [p.sw.lng, p.sw.lat], 24, 500);
  };

  // Open on the farmer's own position as soon as the phone has it, unless they already moved the map.
  const hasFix = fix != null;
  useEffect(() => {
    if (!fix || moved.current) return;
    setCentre({ lat: fix.lat, lng: fix.lng });
    frame(fix, radiusKm);
    // Only when the first position arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasFix]);

  const circle = useMemo(() => {
    const r = plan.radiusKm * 1000;
    const points = Array.from({ length: 73 }, (_, i) => {
      const a = (i / 72) * 2 * Math.PI;
      const p = latLngAt(centre, r * Math.cos(a), r * Math.sin(a));
      return [p.lng, p.lat];
    });
    return { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: points } };
  }, [centre, plan.radiusKm]);

  const running = maps.find((m) => m.percent < 100 && !m.failed);
  const lastDone = useRef(new Set<string>());
  useEffect(() => {
    for (const m of maps) {
      if (m.percent >= 100) continue;
      lastDone.current.add(m.name);
    }
    for (const m of maps) {
      if (m.percent >= 100 && lastDone.current.delete(m.name)) {
        success();
        toast.show({ message: t("mapSaved") });
      }
    }
  }, [maps, t, toast]);

  if (!Mapbox) {
    return (
      <View className="flex-1 justify-center bg-background px-margin">
        <Stack.Screen options={{ title: t("offlineMap") }} />
        <MenuAction />
        <SymbolView {...symbolProps("map")} size={44} tintColor={c.mutedForeground} />
        <Text className="mt-inset text-[22px] font-bold leading-[28px] text-foreground">{t("mapMissing")}</Text>
      </View>
    );
  }
  const { MapView, Camera, ShapeSource, LineLayer, StyleURL } = Mapbox;

  const start = async () => {
    setStarting(true);
    try {
      await saveMap(centre.lat, centre.lng, radiusKm);
    } catch {
      toast.show({ message: t("mapFailed") });
    } finally {
      setStarting(false);
    }
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("offlineMap") }} />
      <MenuAction />
      <View style={{ height: Math.round(height * 0.4) }}>
        <MapView
          style={StyleSheet.absoluteFill}
          styleURL={StyleURL.Satellite}
          pitchEnabled={false}
          rotateEnabled={false}
          compassEnabled={false}
          scaleBarEnabled={false}
          onCameraChanged={(state) => {
            if (state.gestures.isGestureActive) moved.current = true;
          }}
          onMapIdle={(state) => {
            const [lng, lat] = state.properties.center;
            if (typeof lat === "number" && typeof lng === "number") setCentre({ lat, lng });
          }}
        >
          <Camera ref={camera} defaultSettings={{ centerCoordinate: [START.lng, START.lat], zoomLevel: 5 }} />
          <ShapeSource id="offline-area" shape={circle}>
            <LineLayer id="offline-area-edge" style={{ lineColor: LINE, lineWidth: 2.5 }} />
          </ShapeSource>
        </MapView>
        <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center justify-center">
          <SymbolView {...symbolProps("plus")} size={30} tintColor={LINE} />
        </View>
        {fix ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("myPosition")}
            onPress={() => {
              tick();
              moved.current = false;
              setCentre({ lat: fix.lat, lng: fix.lng });
              frame(fix, radiusKm);
            }}
            className="absolute bottom-inset right-inset min-h-[48px] min-w-[48px] items-center justify-center rounded-control bg-background active:opacity-70"
          >
            <SymbolView {...symbolProps("location.fill")} size={22} tintColor={c.foreground} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        className="flex-1"
        data={maps}
        keyExtractor={(m) => m.name}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16 }}
        ListHeaderComponent={
          <View>
            <Text className="text-[17px] leading-[22px] text-foreground">{t("mapPick")}</Text>
            <Text className="mb-item mt-group text-[15px] font-semibold text-muted-foreground">{t("mapRadius")}</Text>
            <View className="flex-row gap-stack">
              {OFFLINE_RADII_KM.map((km) => {
                const on = km === radiusKm;
                return (
                  <Pressable
                    key={km}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      tick();
                      setRadiusKm(km);
                      frame(centre, km);
                    }}
                    className={on ? "min-h-[52px] flex-1 items-center justify-center rounded-control bg-primary active:opacity-80" : "min-h-[52px] flex-1 items-center justify-center rounded-control bg-secondary active:opacity-70"}
                  >
                    <Text className={on ? "text-[17px] font-bold text-primary-foreground" : "text-[17px] font-semibold text-foreground"}>{km} km</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text className="mt-item text-[15px] text-muted-foreground">{t("mapDetailHint")}</Text>
            <Text className="mb-item mt-group text-[15px] font-semibold text-muted-foreground">{t("mapsOnPhone")}</Text>
          </View>
        }
        ListEmptyComponent={<Text className="text-[17px] leading-[22px] text-muted-foreground">{t("mapsNone")}</Text>}
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => (
          <View className="min-h-[64px] flex-row items-center gap-item">
            <View className="flex-1">
              <Text className="text-[17px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {item.radiusKm} km · {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
              </Text>
              <Text className={item.failed ? "text-[15px] text-destructive" : "text-[15px] text-muted-foreground"} style={{ fontVariant: ["tabular-nums"] }}>
                {item.failed ? t("mapFailed") : item.percent >= 100 ? new Date(item.createdAt).toLocaleDateString() : `${t("mapSaving")} ${item.percent}%`}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t("delete")} onPress={() => setTarget(item)} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-control active:bg-secondary">
              <SymbolView {...symbolProps("trash")} size={22} tintColor={c.mutedForeground} />
            </Pressable>
          </View>
        )}
      />

      <View className="bg-background px-margin pt-item" style={{ paddingBottom: insets.bottom + 16 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: starting || !!running }}
          disabled={starting || !!running}
          onPress={start}
          className={starting || running ? "min-h-[64px] items-center justify-center rounded-control bg-primary px-4 opacity-60" : "min-h-[64px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80"}
        >
          <Text className="text-[17px] font-bold text-primary-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            {running ? `${t("mapSaving")} ${running.percent}%` : t("mapSave")}
          </Text>
          {running ? null : <Text className="text-[13px] text-primary-foreground">{t("mapSize").replace("{mb}", String(plan.megabytes))}</Text>}
        </Pressable>
      </View>

      <ConfirmDelete
        open={target != null}
        title={t("deleteMapAsk")}
        unsent={false}
        sureBody={t("deleteMapSure")}
        onClose={() => setTarget(null)}
        onDelete={() => {
          if (target) deleteMap(target.name).catch(() => toast.show({ message: t("notSaved") }));
        }}
      />
    </View>
  );
}

function Separator() {
  return <View className="h-hairline bg-border" />;
}
