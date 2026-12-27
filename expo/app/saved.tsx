import { Image } from "expo-image";
import { Stack, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { FlatList, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { ConfirmDelete } from "@/components/field/ConfirmDelete";
import { Text } from "@/components/ui/Text";
import { livePlots, waitingPlots } from "@/lib/field/areas";
import { mediaUri } from "@/lib/field/disk";
import { farmerRecords, groupCell, sendPercent, waitingToSend } from "@/lib/field/rules";
import { deleteRecords, useField } from "@/lib/field/store";
import { sendNow, useSync } from "@/lib/field/sync";
import type { FieldRecord } from "@/lib/field/types";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const icons = { spot: "leaf.fill", photo: "camera.fill", video: "video.fill", note: "square.and.pencil" } as const;

export function SyncLine() {
  const t = useT();
  const { phase, progress } = useSync();
  if (progress) return <SendBar />;
  const message =
    phase === "sending" ? t("sending")
    : phase === "offline" ? t("offline")
    : phase === "serverNotReady" ? t("serverNotReady")
    : phase === "needsFarmerId" ? t("needsFarmerId")
    : phase === "refused" ? t("refused")
    : null;
  return message ? <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{message}</Text> : null;
}

/** How far the send has come: records dealt with out of this run, and a bar that also moves while a large video goes up. */
export function SendBar() {
  const t = useT();
  const { progress } = useSync();
  if (!progress) return null;
  const percent = sendPercent(progress.done, progress.total, progress.part);
  return (
    <View className="mt-item" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
      <View className="flex-row items-baseline justify-between">
        <Text className="text-[17px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {t("sendingCount").replace("{a}", String(Math.min(progress.done + 1, progress.total))).replace("{b}", String(progress.total))}
        </Text>
        <Text className="text-[17px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>{percent}%</Text>
      </View>
      <View className="mt-stack h-[12px] overflow-hidden rounded-full bg-secondary">
        <View className="h-[12px] rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </View>
    </View>
  );
}

export default function SavedScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { records: all, areas, settings } = useField();
  const { phase } = useSync();
  const [target, setTarget] = useState<FieldRecord | null>(null);
  // A farmer sees and deletes only their own records; other farmers' records on this phone are only counted.
  const records = farmerRecords(all, settings.farmerId);
  // Plots are listed on their own screen; here they only count towards what is waiting.
  const plotsWaiting = waitingPlots(areas).filter((a) => a.farmerId === settings.farmerId).length;
  const waiting = waitingToSend(records).length + plotsWaiting;
  const othersWaiting = waitingToSend(all).length + waitingPlots(areas).length - waiting;
  const hasPlots = livePlots(areas, settings.farmerId).length > 0;
  const plotsLine = plotsWaiting || hasPlots ? (
    <Pressable accessibilityRole="button" onPress={() => router.push("/areas")} className="mt-stack min-h-[44px] flex-row items-center gap-stack active:opacity-70">
      <SymbolView {...symbolProps("map.fill")} size={20} tintColor={c.primary} />
      <Text className="flex-1 text-[15px] font-semibold text-primary">{plotsWaiting ? t("plotsWaiting").replace("{n}", String(plotsWaiting)) : t("plots")}</Text>
      <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.primary} />
    </Pressable>
  ) : null;
  const others = othersWaiting ? (
    <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("othersWaiting").replace("{n}", String(othersWaiting))}</Text>
  ) : null;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("saved") }} />
      <MenuAction />
      <FlatList
        data={records}
        keyExtractor={(r) => r.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32, flexGrow: 1 }}
        ListHeaderComponent={
          records.length ? (
            <View className="pb-inset">
              <View className="flex-row items-baseline gap-stack">
                <Text className="text-[34px] font-bold leading-[41px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{waiting}</Text>
                <Text className="flex-1 text-[17px] font-semibold text-foreground">{waiting ? t("waiting").toLowerCase() : t("allSent").toLowerCase()}</Text>
              </View>
              <Text className="text-[15px] text-muted-foreground">{records.length} {t("onThisPhone")}</Text>
              {others}
              {plotsLine}
              <SyncLine />
              {waiting || othersWaiting ? (
                <Pressable accessibilityRole="button" disabled={phase === "sending"} onPress={sendNow} className="mt-item min-h-[56px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4 active:opacity-80">
                  <SymbolView {...symbolProps("icloud.and.arrow.up")} size={22} tintColor={c.primaryForeground} />
                  <Text className="text-[17px] font-bold text-primary-foreground">{phase === "sending" ? t("sending") : t("sendNow")}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View className="ml-[68px] h-hairline bg-border" />}
        ListEmptyComponent={
          <View className="flex-1 justify-center">
            <Text className="text-[22px] font-bold text-foreground">{t("nothingYet")}</Text>
            <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("nothingYetBody")}</Text>
            {others}
            {plotsLine}
            {plotsWaiting || othersWaiting ? (
              <Pressable accessibilityRole="button" disabled={phase === "sending"} onPress={sendNow} className="mt-item min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
                <Text className="text-[17px] font-semibold text-foreground">{phase === "sending" ? t("sending") : t("sendNow")}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => router.dismissTo("/walk")} className="mt-group min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
              <Text className="text-[17px] font-bold text-primary-foreground">{t("startWalking")}</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <View className="min-h-[72px] flex-row items-center gap-item py-stack">
            {item.kind === "photo" && item.mediaName ? (
              <Image source={{ uri: mediaUri(item.mediaName) }} contentFit="cover" transition={200} style={{ width: 56, height: 56, borderRadius: 12, borderWidth: 1, borderColor: c.border }} />
            ) : (
              <View className={item.kind === "spot" ? "h-[56px] w-[56px] items-center justify-center rounded-control bg-primary" : "h-[56px] w-[56px] items-center justify-center rounded-control bg-secondary"}>
                <SymbolView {...symbolProps(icons[item.kind])} size={24} tintColor={item.kind === "spot" ? c.primaryForeground : c.foreground} />
              </View>
            )}
            <View className="flex-1">
              <Text className="text-[17px] font-semibold text-foreground" numberOfLines={2}>
                {item.kind === "note" && item.note ? item.note : t(item.kind)}
              </Text>
              <Text className="text-[13px] text-muted-foreground" style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }}>{groupCell(item.cell)}</Text>
              <Text className="text-[13px] text-muted-foreground">
                {new Date(item.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </Text>
              <Text className={item.sync === "sent" ? "text-[13px] font-semibold text-primary" : item.sync === "rejected" ? "text-[13px] font-semibold text-destructive" : "text-[13px] font-semibold text-foreground"}>
                {item.sync === "sent" ? t("sent") : item.sync === "rejected" ? t(item.rejectReason === "too_close" ? "rejectedClose" : "rejectedTaken") : t("waiting")}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t("delete")} onPress={() => setTarget(item)} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-control active:bg-secondary">
              <SymbolView {...symbolProps("trash")} size={22} tintColor={c.mutedForeground} />
            </Pressable>
          </View>
        )}
      />
      <ConfirmDelete
        open={target != null}
        title={t("deleteAsk")}
        unsent={target != null && target.sync !== "sent"}
        onClose={() => setTarget(null)}
        onDelete={() => target && deleteRecords([target.id])}
      />
    </View>
  );
}
