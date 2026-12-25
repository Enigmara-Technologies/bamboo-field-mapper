import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useState } from "react";
import { AppState, KeyboardAvoidingView, Modal, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EarningsSheet } from "@/components/field/EarningsSheet";
import { FarmerSheet } from "@/components/field/FarmerSheet";
import { AlertPrimer } from "@/components/field/AlertPrimer";
import { StartScreen } from "@/components/field/StartScreen";
import { FieldMap } from "@/components/field/FieldMap";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { bambooIndex, blockFor, cellAt, cellCentre, cellStepM, freeCellNear } from "@/lib/field/h3";
import { otherPlotCells, plotCells, plotClumps, waitingPlots } from "@/lib/field/areas";
import { networkEarnings } from "@/lib/field/network";
import { ImagePicker } from "@/lib/field/native";
import {
  canRegister, clumpCount, DEFAULT_RATE_PER_CLUMP, estimateEarnings, farmerRecords, formatMoney, gpsQuality, groupCell, groupFarmerId,
  MIN_ACCURACY_M, myCells, needsWhoCheck, otherFarmersCells, waitingToSend,
} from "@/lib/field/rules";
import { activeFarmer, addRecord, confirmStillMe, signOut, useField, type NewRecord } from "@/lib/field/store";
import { runSync } from "@/lib/field/sync";
import type { RecordKind } from "@/lib/field/types";
import { useGps } from "@/lib/field/useGps";
import { success, tick } from "@/lib/haptics";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** The app opens on the start screen; the walk screen follows once whoever holds the phone has said who they are. */
export default function Home() {
  const field = useField();
  return field.ready && field.entered && activeFarmer(field) ? <WalkScreen /> : <StartScreen />;
}

function WalkScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const field = useField();
  const { records, areas, taken, minSpacingM, settings, currency, paymentMonths } = field;
  const farmer = activeFarmer(field);
  const farmerId = farmer?.id ?? "";
  const [farmerOpen, setFarmerOpen] = useState(false);
  const [earningsOpen, setEarningsOpen] = useState(false);
  const [whoCheck, setWhoCheck] = useState(false);
  const { gps, turnOn, satellites } = useGps();
  const [chosen, setChosen] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const fix = gps.status === "fix" ? gps.fix : null;
  const under = fix ? cellAt(fix.lat, fix.lng) : null;
  const cell = chosen ?? under;
  // Only the signed-in farmer's own records are theirs; anyone else's bamboo on this phone is blocked like the rest.
  const own = useMemo(() => farmerRecords(records, farmerId), [records, farmerId]);
  // Bamboo the farmer marked by hand and bamboo the app placed inside their plots.
  const marked = useMemo(() => new Set([...myCells(own), ...plotCells(areas, farmerId)]), [own, areas, farmerId]);
  const others = useMemo(() => new Set([...taken, ...otherFarmersCells(records, farmerId), ...otherPlotCells(areas, farmerId)]), [taken, records, areas, farmerId]);
  const bamboo = useMemo(() => bambooIndex(marked, others), [marked, others]);
  const clumps = clumpCount(records, farmerId, farmer?.stats?.registered ?? null, areas);
  const rate = field.ratePerClump ?? DEFAULT_RATE_PER_CLUMP;
  const monthly = estimateEarnings(clumps, rate, paymentMonths).monthly;

  // A phone that lay unused for hours may be in someone else's hands: ask before anything is recorded under this name.
  const lastActive = farmer ? Math.max(settings.activeSince ?? 0, own[0]?.createdAt ?? 0) : null;
  useEffect(() => {
    const check = () => {
      if (needsWhoCheck(lastActive, Date.now())) setWhoCheck(true);
    };
    check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => sub.remove();
  }, [lastActive]);
  const waiting = waitingToSend(records).length + waitingPlots(areas).length;
  const quality = gpsQuality(fix?.accuracyM ?? null);
  const isMarked = cell ? marked.has(cell) : false;
  // The farmer's rule: nothing is registered unless the position is accurate to 8 m or better.
  const sure = canRegister(fix?.accuracyM ?? null);
  const tooWeak = t("gpsTooWeak").replace("{m}", String(MIN_ACCURACY_M));
  // A bamboo may not go where anyone already registered one, nor closer to one than the planting distance.
  const block = useMemo(() => (cell ? blockFor(cell, bamboo, minSpacingM) : null), [cell, bamboo, minSpacingM]);
  const nearest = useMemo(
    () => (cell ? bamboo.nearestM(cell, minSpacingM + cellStepM(cell) * 3) : null),
    [cell, bamboo, minSpacingM],
  );
  const metres = (d: number) => (Math.floor(d * 10) / 10).toFixed(1);
  const blockText =
    block?.reason === "taken" ? t("takenByOther")
    : block?.reason === "tooClose" ? t("tooClose").replace("{d}", metres(block.distanceM)).replace("{m}", String(minSpacingM))
    : null;

  const save = async (kind: RecordKind, extra: Pick<NewRecord, "note" | "media"> = {}) => {
    if (!farmer) {
      setFarmerOpen(true);
      return;
    }
    if (!fix || !cell) {
      toast.show({ message: t("waitForGps") });
      return;
    }
    if (!canRegister(fix.accuracyM)) {
      toast.show({ message: tooWeak });
      return;
    }
    if (kind === "spot") {
      const blocked = blockFor(cell, bamboo, minSpacingM);
      if (blocked) {
        if (blockText) toast.show({ message: blockText });
        return;
      }
    }
    const centre = cellCentre(cell);
    setBusy(true);
    try {
      await addRecord({
        kind, cell, cellLat: centre.lat, cellLng: centre.lng,
        deviceLat: fix.lat, deviceLng: fix.lng, accuracyM: fix.accuracyM, altitudeM: fix.altitudeM, ...extra,
      });
      success();
      toast.show({ message: t("savedOnPhone") });
      runSync();
    } catch {
      toast.show({ message: t("notSaved") });
    } finally {
      setBusy(false);
    }
  };

  const capture = async (kind: "photo" | "video") => {
    if (!farmer) {
      setFarmerOpen(true);
      return;
    }
    if (!fix) {
      toast.show({ message: t("waitForGps") });
      return;
    }
    if (!canRegister(fix.accuracyM)) {
      toast.show({ message: tooWeak });
      return;
    }
    if (!ImagePicker) {
      toast.show({ message: t("cameraMissing") });
      return;
    }
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        toast.show({ message: t("cameraDenied") });
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: kind === "photo" ? ["images"] : ["videos"],
        quality: 0.8,
        videoMaxDuration: 180,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const fromName = /\.([a-z0-9]{2,5})$/i.exec(asset.fileName ?? asset.uri)?.[1]?.toLowerCase();
      const extension = fromName ?? (kind === "photo" ? "jpg" : "mp4");
      const mime = asset.mimeType ?? (kind === "photo" ? "image/jpeg" : "video/mp4");
      await save(kind, { media: { uri: asset.uri, mime, extension } });
    } catch {
      toast.show({ message: t("cameraMissing") });
    }
  };

  const gpsLabel = quality === "good" ? t("gpsGood") : quality === "fair" ? t("gpsFair") : t("gpsWeak");
  const depth = { borderWidth: 1, borderColor: c.border, shadowColor: c.foreground, shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4 };

  return (
    <View className="flex-1 bg-background">
      <View className="flex-1">
        {fix && cell ? (
          <FieldMap
            me={fix}
            following={!moved}
            onMoved={() => setMoved(true)}
            selected={cell}
            bamboo={bamboo}
            minSpacingM={minSpacingM}
            label={t("walk")}
            onSelect={(next) => {
              tick();
              // A tap just inside a bamboo's circle lands on the closest point that keeps the distance.
              const free = freeCellNear(next, bamboo, minSpacingM);
              setChosen(free === under ? null : free);
            }}
          />
        ) : (
          <View className="flex-1 justify-center px-margin" style={{ paddingTop: insets.top }}>
            {gps.status === "ask" ? (
              <>
                <SymbolView {...symbolProps("location.fill")} size={44} tintColor={c.primary} />
                <Text className="mt-inset text-[28px] font-bold leading-[34px] text-foreground">{t("gpsOffTitle")}</Text>
                <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("gpsOffBody")}</Text>
                <Pressable accessibilityRole="button" onPress={turnOn} className="mt-group min-h-[60px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
                  <Text className="text-[17px] font-bold text-primary-foreground">{t("gpsContinue")}</Text>
                </Pressable>
              </>
            ) : gps.status === "finding" ? (
              <>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("gpsFinding")}</Text>
                <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("gpsFindingHint")}</Text>
              </>
            ) : (
              <>
                <SymbolView {...symbolProps("exclamationmark.triangle.fill")} size={44} tintColor={c.destructive} />
                <Text className="mt-inset text-[22px] font-bold leading-[28px] text-foreground">
                  {gps.status === "denied" ? t("gpsDenied") : t("gpsMissing")}
                </Text>
                {gps.status === "denied" ? (
                  <Pressable accessibilityRole="button" onPress={turnOn} className="mt-group min-h-[60px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
                    <Text className="text-[17px] font-bold text-primary-foreground">{t("gpsContinue")}</Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        )}

        {/* Status, the two other places and who is signed in, floating over the grid. Only the status box gives way when space is short. */}
        <View pointerEvents="box-none" className="absolute left-0 right-0 px-inset" style={{ top: insets.top + 12 }}>
          <View pointerEvents="box-none" className="flex-row items-start gap-stack">
            <View pointerEvents="box-none" className="flex-1 flex-row">
              {fix ? (
                <View testID="gps-status" className="min-h-[48px] flex-shrink flex-row items-center gap-stack rounded-control bg-background px-item py-inline" style={depth}>
                  <View className={quality === "weak" ? "h-[12px] w-[12px] rounded-full bg-destructive" : quality === "fair" ? "h-[12px] w-[12px] rounded-full bg-foreground/50" : "h-[12px] w-[12px] rounded-full bg-primary"} />
                  <View className="flex-shrink">
                    <Text className="text-[15px] font-bold leading-[19px] text-foreground">{gpsLabel}</Text>
                    <Text className="text-[13px] leading-[17px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                      ± {fix.accuracyM != null ? Math.round(fix.accuracyM) : "–"} m
                      {satellites ? ` · ${t("satShort").replace("{n}", String(satellites.used))}` : ""}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={waiting ? `${t("saved")}, ${waiting} ${t("toSend")}` : t("saved")}
              onPress={() => router.push("/saved")}
              className="min-h-[48px] min-w-[48px] flex-shrink-0 flex-row items-center justify-center gap-inline rounded-control bg-background px-item active:opacity-70"
              style={depth}
            >
              <SymbolView {...symbolProps("tray.fill")} size={22} tintColor={c.foreground} />
              {waiting ? <Text className="text-[15px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{waiting}</Text> : null}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t("settings")} onPress={() => router.push("/settings")} className="min-h-[48px] min-w-[48px] flex-shrink-0 items-center justify-center rounded-control bg-background active:opacity-70" style={depth}>
              <SymbolView {...symbolProps("gearshape.fill")} size={22} tintColor={c.foreground} />
            </Pressable>
          </View>
          {field.ready ? (
            <View pointerEvents="box-none" className="mt-stack flex-row">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={farmer ? `${t("farmer")}: ${farmer.name || farmer.id}` : t("signIn")}
                onPress={() => setFarmerOpen(true)}
                className="min-h-[44px] flex-shrink flex-row items-center gap-stack rounded-control bg-background px-item active:opacity-70"
                style={depth}
              >
                <SymbolView {...symbolProps("person.fill")} size={20} tintColor={farmer ? c.foreground : c.primary} />
                <Text numberOfLines={1} className={farmer ? "flex-shrink text-[15px] font-bold text-foreground" : "flex-shrink text-[15px] font-bold text-primary"}>
                  {farmer ? farmer.name || groupFarmerId(farmer.id) : t("signIn")}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {(chosen || moved) && fix ? (
          <View pointerEvents="box-none" className="absolute bottom-inset right-inset">
            <Pressable accessibilityRole="button" onPress={() => {
                setChosen(null);
                setMoved(false);
              }}
              className="min-h-[48px] flex-row items-center gap-stack rounded-control bg-background px-inset active:opacity-70"
              style={depth}
            >
              <SymbolView {...symbolProps("location.fill")} size={20} tintColor={c.foreground} />
              <Text className="text-[15px] font-bold text-foreground">{t("backToMe")}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* The controls sit on their own ground under the grid, in thumb reach. */}
      <View className="border-t-hairline border-border bg-background px-margin pt-inset" style={{ paddingBottom: insets.bottom + 16 }}>
        <View className="flex-row items-baseline justify-between">
          <Text className="text-[15px] font-semibold text-muted-foreground">{chosen ? t("chosenSpot") : t("youAreHere")}</Text>
          <Text className="text-[15px] text-foreground" style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontVariant: ["tabular-nums"] }}>
            {cell ? groupCell(cell) : "····· ····· ·····"}
          </Text>
        </View>

        {!farmer ? (
          field.ready ? (
            <>
              <Text className="mt-item text-[17px] font-semibold leading-[24px] text-foreground">{t("signInFirst")}</Text>
              <Pressable accessibilityRole="button" onPress={() => setFarmerOpen(true)} className="mt-item min-h-[64px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4 active:opacity-80">
                <SymbolView {...symbolProps("person.fill")} size={22} tintColor={c.primaryForeground} />
                <Text className="text-[17px] font-bold text-primary-foreground">{t("signIn")}</Text>
              </Pressable>
            </>
          ) : null
        ) : (
        <>
        {fix && !sure ? (
          <View className="mt-item flex-row items-center gap-stack rounded-control bg-destructive/10 px-inset py-item">
            <SymbolView {...symbolProps("exclamationmark.triangle.fill")} size={22} tintColor={c.destructive} />
            <Text className="flex-1 text-[15px] font-semibold leading-[20px] text-destructive">{tooWeak}</Text>
          </View>
        ) : null}

        {blockText ? (
          <View className="mt-item flex-row items-center gap-stack rounded-control bg-destructive/10 px-inset py-item">
            <SymbolView {...symbolProps("xmark.circle.fill")} size={22} tintColor={c.destructive} />
            <Text className="flex-1 text-[15px] font-semibold leading-[20px] text-destructive">{blockText}</Text>
          </View>
        ) : nearest != null && !isMarked ? (
          <Text className="mt-stack text-[15px] font-semibold text-primary">
            {t(nearest <= minSpacingM + cellStepM(cell as string) * 0.6 ? "goodDistance" : "nearestBamboo").replace("{d}", metres(nearest))}
          </Text>
        ) : null}

        {isMarked ? (
          <View className="mt-item min-h-[64px] flex-row items-center justify-center gap-stack rounded-control bg-primary/15">
            <SymbolView {...symbolProps("checkmark.circle.fill")} size={24} tintColor={c.primary} />
            <Text className="text-[17px] font-bold text-primary">{t("marked")}</Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !sure || busy || block != null }}
            disabled={busy}
            onPress={() => save("spot")}
            className={sure && !block ? "mt-item min-h-[64px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4 active:opacity-80" : "mt-item min-h-[64px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4 opacity-40"}
          >
            <SymbolView {...symbolProps("leaf.fill")} size={22} tintColor={c.primaryForeground} />
            <Text className="text-[17px] font-bold text-primary-foreground">{t("markHere")}</Text>
          </Pressable>
        )}

        <View className="mt-item flex-row gap-item">
          {(
            [
              { key: "photo", icon: "camera.fill", onPress: () => capture("photo") },
              { key: "video", icon: "video.fill", onPress: () => capture("video") },
              { key: "note", icon: "square.and.pencil", onPress: () => (sure ? setNoteOpen(true) : toast.show({ message: fix ? tooWeak : t("waitForGps") })) },
              // Land where bamboo can go everywhere is drawn as a plot instead of marked spot by spot.
              { key: "plots", icon: "map.fill", onPress: () => router.push("/areas") },
            ] as const
          ).map((a) => (
            <Pressable
              key={a.key}
              accessibilityRole="button"
              disabled={busy}
              onPress={a.onPress}
              className={sure || a.key === "plots" ? "min-h-[60px] flex-1 items-center justify-center gap-inline rounded-control bg-secondary active:opacity-70" : "min-h-[60px] flex-1 items-center justify-center gap-inline rounded-control bg-secondary opacity-40"}
            >
              <SymbolView {...symbolProps(a.icon)} size={22} tintColor={c.foreground} />
              <Text numberOfLines={1} className="text-[15px] font-semibold text-foreground">{t(a.key)}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("earningsTitle")}
          onPress={() => setEarningsOpen(true)}
          className="mt-item min-h-[52px] flex-row items-center gap-stack rounded-control bg-primary/10 px-inset py-stack active:opacity-70"
        >
          <Text className="flex-1 text-[15px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{t("registeredSpots").replace("{n}", String(clumps))}</Text>
          <Text className="flex-shrink text-right text-[15px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>
            ≈ {t("perMonth").replace("{a}", formatMoney(monthly, currency))}
          </Text>
          <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.primary} />
        </Pressable>
        {farmer?.role === "facilitator" || farmer?.role === "ambassador" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("myNetwork")}
            onPress={() => router.push("/network")}
            className="mt-stack min-h-[52px] flex-row items-center gap-stack rounded-control bg-secondary px-inset py-stack active:opacity-70"
          >
            <SymbolView {...symbolProps("person.3")} size={22} tintColor={c.foreground} />
            <Text numberOfLines={1} className="flex-1 text-[15px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              {farmer.network ? t("networkStrip").replace("{n}", String(farmer.network.farmers)) : t("myNetwork")}
            </Text>
            {farmer.network ? (
              <Text className="flex-shrink text-right text-[15px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                ≈ {t("perMonth").replace("{a}", formatMoney(networkEarnings(farmer.network).possible, farmer.network.currency))}
              </Text>
            ) : null}
            <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
          </Pressable>
        ) : null}
        </>
        )}
      </View>

      <FarmerSheet
        open={farmerOpen}
        onClose={() => setFarmerOpen(false)}
        onNetwork={() => {
          setFarmerOpen(false);
          router.push("/network");
        }}
      />
      <AlertPrimer />
      <EarningsSheet
        open={earningsOpen}
        onClose={() => setEarningsOpen(false)}
        clumps={clumps}
        waiting={waitingToSend(own).filter((r) => r.kind === "spot").length + plotClumps(areas, farmerId).waiting}
        approved={farmer?.stats ? farmer.stats.approved : null}
        ratePerClump={rate}
        rateIsDefault={field.ratePerClump == null}
        currency={currency}
        months={paymentMonths}
      />
      <Modal visible={whoCheck && farmer != null} transparent animationType="fade" onRequestClose={() => setWhoCheck(false)}>
        <View className="flex-1 items-center justify-center bg-black/60 px-margin">
          <View className="w-full max-w-[420px] rounded-card bg-background p-margin">
            <Text className="text-[22px] font-bold leading-[28px] text-foreground">{t("stillYouTitle").replace("{name}", farmer?.name || farmerId)}</Text>
            <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("stillYouBody")}</Text>
            <View className="mt-group gap-item">
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setWhoCheck(false);
                  confirmStillMe();
                }}
                className="min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80"
              >
                <Text className="text-[17px] font-bold text-primary-foreground">{t("stillYouYes")}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  setWhoCheck(false);
                  await signOut();
                  setFarmerOpen(true);
                }}
                className="min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70"
              >
                <Text className="text-[17px] font-semibold text-foreground">{t("stillYouNo")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={noteOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setNoteOpen(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View className="flex-1 bg-background px-margin" style={{ paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 16 }}>
            <Text className="text-[22px] font-bold text-foreground">{t("noteTitle")}</Text>
            <Input
              autoFocus
              multiline
              value={note}
              onChangeText={setNote}
              placeholder={t("notePlaceholder")}
              textAlignVertical="top"
              className="mt-inset min-h-[160px] flex-1 text-[17px]"
            />
            <View className="mt-inset flex-row gap-item">
              <Pressable accessibilityRole="button" onPress={() => setNoteOpen(false)} className="min-h-[56px] flex-1 items-center justify-center rounded-control bg-secondary active:opacity-70">
                <Text className="text-[17px] font-semibold text-foreground">{t("cancel")}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!note.trim() || busy}
                onPress={async () => {
                  await save("note", { note: note.trim() });
                  setNote("");
                  setNoteOpen(false);
                }}
                className={note.trim() ? "min-h-[56px] flex-1 items-center justify-center rounded-control bg-primary active:opacity-80" : "min-h-[56px] flex-1 items-center justify-center rounded-control bg-primary opacity-40"}
              >
                <Text className="text-[17px] font-bold text-primary-foreground">{t("save")}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
