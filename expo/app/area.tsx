import { useLocalSearchParams, useNavigation, usePreventRemove, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AreaMap } from "@/components/field/AreaMap";
import { ConfirmDelete } from "@/components/field/ConfirmDelete";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { areaM2, formatCount, formatHa, hitOutline, livePlots, MAX_PLOT_HA, midpoints, nextPlotNumber, otherPlotCells, outlineProblem, plotCells, type LatLng } from "@/lib/field/areas";
import { bambooIndex, cellCentre, fillArea } from "@/lib/field/h3";
import { canRegister, DEFAULT_RATE_PER_CLUMP, estimateEarnings, farmerRecords, formatMoney, MIN_ACCURACY_M, myCells, otherFarmersCells } from "@/lib/field/rules";
import { activeFarmer, deletePlot, savePlot, useField } from "@/lib/field/store";
import { runSync } from "@/lib/field/sync";
import { useGps } from "@/lib/field/useGps";
import { success, tick } from "@/lib/haptics";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** Draw the outline of a plot, or change one: the app fills it with bamboo at the planting distance after every change. */
export default function PlotScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const field = useField();
  const { records, areas, taken, minSpacingM, currency, paymentMonths } = field;
  const farmer = activeFarmer(field);
  const farmerId = farmer?.id ?? "";
  // The plot as it was when the screen opened; a send finishing meanwhile must not redraw it under the farmer's finger.
  const existing = useRef(id ? areas.find((a) => a.id === id && a.farmerId === farmerId && !a.deleted) : undefined).current;
  const number = existing?.number ?? nextPlotNumber(areas, farmerId);
  const { gps, turnOn } = useGps();
  const fix = gps.status === "fix" ? gps.fix : null;

  const [corners, setCorners] = useState<LatLng[]>(existing?.boundary ?? []);
  const [history, setHistory] = useState<LatLng[][]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [fit, setFit] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [left, setLeft] = useState(false);
  // The way out the farmer chose after "Leave": it runs only once the guard below is off, or the guard would catch it again.
  const [going, setGoing] = useState<(() => void) | null>(null);
  const dirty = history.length > 0 && !left && going == null;

  const change = (next: LatLng[]) => {
    setHistory((h) => [...h.slice(-49), corners]);
    setCorners(next);
  };

  // Everything already registered, without this plot's own clumps: they are placed again from the new outline.
  const bamboo = useMemo(() => {
    const own = farmerRecords(records, farmerId);
    const mine = new Set([...myCells(own), ...plotCells(areas, farmerId, existing?.id)]);
    const old = new Set(existing?.cells ?? []);
    const others = new Set([...otherFarmersCells(records, farmerId), ...otherPlotCells(areas, farmerId)]);
    for (const cell of taken) if (!old.has(cell)) others.add(cell);
    return bambooIndex(mine, others);
  }, [records, areas, taken, farmerId, existing]);

  const problem = outlineProblem(corners);
  const ground = corners.length >= 3 ? areaM2(corners) : 0;
  const [filled, setFilled] = useState<{ cells: string[]; skipped: number; for: LatLng[] } | null>(null);
  useEffect(() => {
    if (problem) {
      setFilled(null);
      return;
    }
    // After the screen has drawn the new outline, so a large plot does not hold up the finger.
    const timer = setTimeout(() => setFilled({ ...fillArea(corners, minSpacingM, bamboo), for: corners }), 30);
    return () => clearTimeout(timer);
  }, [corners, problem, minSpacingM, bamboo]);
  const counting = !problem && filled?.for !== corners;
  const cells = !problem && filled ? filled.cells : [];
  const clumps = useMemo(() => cells.map(cellCentre), [cells]);
  const others = useMemo(() => livePlots(areas, farmerId).filter((a) => a.id !== existing?.id).map((a) => a.boundary), [areas, farmerId, existing]);
  const monthly = estimateEarnings(cells.length, field.ratePerClump ?? DEFAULT_RATE_PER_CLUMP, paymentMonths).monthly;

  usePreventRemove(dirty, ({ data }) => setLeave(() => () => navigation.dispatch(data.action)));
  useEffect(() => {
    if (left) router.back();
  }, [left, router]);
  useEffect(() => {
    going?.();
  }, [going]);

  const tooWeak = t("gpsTooWeak").replace("{m}", String(MIN_ACCURACY_M));
  const onTap = (p: LatLng, reachM: number) => {
    const hit = hitOutline(corners, p, reachM);
    tick();
    if (hit?.kind === "corner") {
      setSelected(selected === hit.index ? null : hit.index);
    } else if (selected != null) {
      change(corners.map((q, i) => (i === selected ? p : q)));
    } else if (hit?.kind === "side") {
      const at = midpoints(corners)[hit.index];
      change([...corners.slice(0, hit.index + 1), at, ...corners.slice(hit.index + 1)]);
      setSelected(hit.index + 1);
    } else if (!existing || corners.length < 3) {
      change([...corners, p]);
    } else {
      toast.show({ message: t("plotHintEdit") });
    }
  };
  const standHere = () => {
    if (!fix) return toast.show({ message: t("waitForGps") });
    if (!canRegister(fix.accuracyM)) return toast.show({ message: tooWeak });
    const p = { lat: fix.lat, lng: fix.lng };
    tick();
    change(selected != null ? corners.map((q, i) => (i === selected ? p : q)) : [...corners, p]);
  };
  const removeCorner = () => {
    if (selected == null) return;
    change(corners.filter((_, i) => i !== selected));
    setSelected(null);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory(history.slice(0, -1));
    setCorners(last);
    setSelected(null);
  };

  const canSave = !problem && !counting && cells.length > 0 && history.length > 0;
  const save = async () => {
    if (!canSave || !filled) return;
    if (!fix) return toast.show({ message: t("waitForGps") });
    // The farmer's rule holds for plots too: nothing is registered unless the position is accurate to 8 m or better.
    if (!canRegister(fix.accuracyM)) return toast.show({ message: tooWeak });
    setBusy(true);
    try {
      const saved = await savePlot({
        id: existing?.id, boundary: corners, areaM2: ground, spacingM: minSpacingM, cells: filled.cells, skipped: filled.skipped,
        deviceLat: fix.lat, deviceLng: fix.lng, accuracyM: fix.accuracyM,
      });
      success();
      toast.show({ message: t("plotSaved").replace("{n}", String(saved.number)) });
      runSync();
      setLeft(true);
    } catch {
      toast.show({ message: t("notSaved") });
    } finally {
      setBusy(false);
    }
  };

  const hint =
    problem === "crosses" ? t("plotCrosses")
    : problem === "tooBig" ? t("plotTooBig").replace("{n}", String(MAX_PLOT_HA))
    : selected != null ? t("plotHintSelected")
    : corners.length === 0 ? t("plotHintStart")
    : problem === "tooFew" ? t("plotHintMore")
    : counting ? t("plotCounting")
    : !cells.length ? t("plotNoRoom")
    : filled?.skipped ? t("plotSkipped").replace("{n}", formatCount(filled.skipped))
    : t("plotHintEdit");
  const bad = problem === "crosses" || problem === "tooBig" || (!problem && !counting && !cells.length);
  const depth = { borderWidth: 1, borderColor: c.border, shadowColor: c.foreground, shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4 };
  const quiet = "min-h-[56px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-secondary px-item active:opacity-70";

  return (
    <View className="flex-1 bg-background">
      <View className="flex-1">
        {fix || corners.length ? (
          <AreaMap
            me={fix}
            corners={corners}
            selected={selected}
            clumps={clumps}
            others={others}
            wrong={problem === "crosses" || problem === "tooBig"}
            fit={fit}
            label={t("plotMap")}
            zoomInLabel={t("zoomIn")}
            zoomOutLabel={t("zoomOut")}
            onTap={onTap}
            onDrag={(p) => selected != null && change(corners.map((q, i) => (i === selected ? p : q)))}
          />
        ) : (
          <View className="flex-1 justify-center px-margin">
            <Text className="text-[28px] font-bold leading-[34px] text-foreground">{gps.status === "denied" ? t("gpsDenied") : gps.status === "missing" ? t("gpsMissing") : t("gpsFinding")}</Text>
            {gps.status === "finding" ? <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("gpsFindingHint")}</Text> : null}
            {gps.status === "ask" || gps.status === "denied" ? (
              <Pressable accessibilityRole="button" onPress={turnOn} className="mt-group min-h-[60px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
                <Text className="text-[17px] font-bold text-primary-foreground">{t("gpsContinue")}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        <View pointerEvents="box-none" className="absolute left-0 right-0 flex-row items-start gap-stack px-inset" style={{ top: insets.top + 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("back")} onPress={() => router.back()} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-control bg-background active:opacity-70" style={depth}>
            <SymbolView {...symbolProps("chevron.left")} size={24} tintColor={c.foreground} />
          </Pressable>
          <View pointerEvents="none" className="flex-1 flex-row">
            <View className="min-h-[48px] flex-shrink justify-center rounded-control bg-background px-inset" style={depth}>
              <Text numberOfLines={1} className="text-[17px] font-bold text-foreground">{existing ? t("plot").replace("{n}", String(number)) : `${t("newPlot")} · ${t("plot").replace("{n}", String(number))}`}</Text>
            </View>
          </View>
          {corners.length >= 2 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("showAll")} onPress={() => setFit((n) => n + 1)} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-control bg-background active:opacity-70" style={depth}>
              <SymbolView {...symbolProps("scope")} size={22} tintColor={c.foreground} />
            </Pressable>
          ) : null}
          {existing ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("delete")} onPress={() => setDeleting(true)} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-control bg-background active:opacity-70" style={depth}>
              <SymbolView {...symbolProps("trash")} size={22} tintColor={c.destructive} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View className="border-t-hairline border-border bg-background px-margin pt-inset" style={{ paddingBottom: insets.bottom + 16 }}>
        <View className="flex-row items-baseline justify-between gap-item">
          <Text testID="plot-ground" className="text-[22px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{t("hectares").replace("{h}", formatHa(ground))}</Text>
          <Text testID="plot-pay" className="flex-shrink text-right text-[17px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>≈ {t("perMonth").replace("{a}", formatMoney(monthly, currency))}</Text>
        </View>
        <Text testID="plot-clumps" className="mt-inline text-[17px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {counting ? t("plotCounting") : t("clumpsApart").replace("{n}", formatCount(cells.length)).replace("{m}", String(minSpacingM))}
        </Text>
        <Text className={bad ? "mt-stack text-[15px] font-semibold leading-[21px] text-destructive" : "mt-stack text-[15px] leading-[21px] text-muted-foreground"}>{hint}</Text>

        <View className="mt-item flex-row gap-item">
          {selected != null ? (
            <>
              <Pressable accessibilityRole="button" onPress={removeCorner} className={quiet}>
                <SymbolView {...symbolProps("trash")} size={20} tintColor={c.foreground} />
                <Text className="flex-shrink text-[15px] font-semibold text-foreground">{t("removeCorner")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setSelected(null)} className={quiet}>
                <SymbolView {...symbolProps("checkmark")} size={20} tintColor={c.foreground} />
                <Text className="flex-shrink text-[15px] font-semibold text-foreground">{t("doneCorner")}</Text>
              </Pressable>
            </>
          ) : (
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !history.length }} onPress={undo} className={history.length ? "min-h-[56px] min-w-[56px] flex-row items-center justify-center gap-stack rounded-control bg-secondary px-item active:opacity-70" : "min-h-[56px] min-w-[56px] flex-row items-center justify-center gap-stack rounded-control bg-secondary px-item opacity-40"}>
              <SymbolView {...symbolProps("arrow.uturn.backward")} size={20} tintColor={c.foreground} />
              <Text className="text-[15px] font-semibold text-foreground">{t("undo")}</Text>
            </Pressable>
          )}
          {selected == null ? (
            <Pressable accessibilityRole="button" onPress={standHere} className={quiet}>
              <SymbolView {...symbolProps("location.fill")} size={20} tintColor={c.foreground} />
              <Text className="flex-shrink text-[15px] font-semibold text-foreground">{t("cornerHere")}</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave || busy }}
          disabled={busy || !canSave}
          onPress={save}
          className={canSave ? "mt-item min-h-[64px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4 active:opacity-80" : "mt-item min-h-[64px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4 opacity-40"}
        >
          <SymbolView {...symbolProps("leaf.fill")} size={22} tintColor={c.primaryForeground} />
          <Text className="text-[17px] font-bold text-primary-foreground">{t("savePlot")}</Text>
        </Pressable>
      </View>

      <ConfirmDelete
        open={deleting}
        title={t("deletePlotAsk").replace("{n}", String(number))}
        unsent={existing != null && existing.sentCells == null}
        sureBody={existing?.sentCells != null ? t("deletePlotSent") : undefined}
        onClose={() => setDeleting(false)}
        onDelete={async () => {
          if (!existing) return;
          await deletePlot(existing.id);
          runSync();
          setLeft(true);
        }}
      />
      <Modal visible={leave != null} transparent animationType="fade" onRequestClose={() => setLeave(null)}>
        <View className="flex-1 items-center justify-center bg-black/60 px-margin">
          <View className="w-full max-w-[420px] rounded-card bg-background p-margin">
            <Text className="text-[22px] font-bold text-foreground">{t("leaveAsk")}</Text>
            <Text className="mt-stack text-[17px] text-muted-foreground">{t("leaveBody")}</Text>
            <View className="mt-group gap-item">
              <Pressable accessibilityRole="button" onPress={() => setLeave(null)} className="min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
                <Text className="text-[17px] font-bold text-primary-foreground">{t("leaveStay")}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const go = leave;
                  setLeave(null);
                  if (go) setGoing(() => go);
                }}
                className="min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70"
              >
                <Text className="text-[17px] font-semibold text-foreground">{t("leaveGo")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
