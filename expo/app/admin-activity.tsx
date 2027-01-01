import { Stack } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminGate, AdminProblemView, AdminSkeleton, Hairline, PAGE } from "@/components/field/AdminParts";
import { MenuAction } from "@/components/field/MenuAction";
import { Text } from "@/components/ui/Text";
import { addEvents, eventTitle, formatWhen, oldestId, type ActivityEvent, type AdminProblem } from "@/lib/field/admin";
import { failed, loadActivity } from "@/lib/field/adminApi";
import { formatCount, formatHa } from "@/lib/field/areas";
import { useHelper } from "@/lib/field/helperSession";
import { groupFarmerId } from "@/lib/field/rules";
import { useField } from "@/lib/field/store";
import { useT } from "@/lib/i18n";
import { useThemeColors } from "@/lib/theme";

/** What reached the back office, newest first: registrations, plots, clumps and review hints. */
export default function AdminActivityScreen() {
  const t = useT();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("aActivity") }} />
      <MenuAction />
      <AdminGate>
        <Activity />
      </AdminGate>
    </View>
  );
}

function Activity() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const language = useField().settings.language === "fil" ? "fil" : "en";
  const helper = useHelper();
  const ok = helper.status === "in" && helper.admin === true;
  const [list, setList] = useState<{ events: ActivityEvent[]; done: boolean }>({ events: [], done: false });
  const [busy, setBusy] = useState<"first" | "more" | null>("first");
  const [problem, setProblem] = useState<AdminProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const held = useRef(list);
  const turn = useRef(0);

  const load = useCallback(async (mode: "first" | "more") => {
    const mine = ++turn.current;
    setBusy(mode);
    setProblem(null);
    const from = mode === "more" ? held.current : { events: [], done: false };
    // Older events are asked for with the id of the last one received.
    const got = await loadActivity(PAGE, oldestId(from.events));
    if (mine !== turn.current) return;
    setBusy(null);
    if (failed(got)) return setProblem(got.problem);
    held.current = addEvents(from, got);
    setList(held.current);
  }, []);
  useEffect(() => {
    turn.current++;
    held.current = { events: [], done: false };
    setList(held.current);
    if (ok) void load("first");
  }, [ok, load]);

  const small = "text-[15px] leading-[21px] text-muted-foreground";
  return (
    <FlatList
      data={list.events}
      keyExtractor={(e) => String(e.id)}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load("first");
        setRefreshing(false);
      }}
      onEndReached={() => {
        if (!busy && !problem && !held.current.done && held.current.events.length) void load("more");
      }}
      onEndReachedThreshold={0.6}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      ItemSeparatorComponent={Hairline}
      ListHeaderComponent={<Text className="mb-stack text-[13px] leading-[18px] text-muted-foreground">{t("aActivityNote")}</Text>}
      ListEmptyComponent={busy === "first" ? <AdminSkeleton /> : problem ? <AdminProblemView problem={problem} onRetry={() => load("first")} /> : <Text className="mt-inset text-[17px] leading-[24px] text-foreground">{t("aNoActivity")}</Text>}
      ListFooterComponent={busy === "more" ? <ActivityIndicator style={{ marginTop: 16 }} color={c.mutedForeground} /> : problem && list.events.length ? <AdminProblemView problem={problem} onRetry={() => load("more")} /> : undefined}
      renderItem={({ item }) => {
        const who = item.farmerName || (item.farmerId ? groupFarmerId(item.farmerId) : "");
        const what =
          item.kind === "plot" || item.kind === "plot_changed"
            ? [item.plotNumber != null ? t("aPlotN").replace("{n}", String(item.plotNumber)) : null, item.areaM2 != null ? `${formatHa(item.areaM2)} ha` : null, item.clumps != null ? t("aClumpsN").replace("{n}", formatCount(item.clumps)) : null]
            : item.kind === "clump"
              ? [t("aClumpsN").replace("{n}", formatCount(item.quantity))]
              : item.kind === "fraud"
                ? [t("aEvFraudNote")]
                : [item.code ? t("aWithCode").replace("{code}", item.code) : null];
        return (
          <View testID={`event-${item.id}`} className="py-item">
            <Text className="text-[17px] font-semibold leading-[22px] text-foreground">{t(eventTitle(item))}</Text>
            <Text className={small} style={{ fontVariant: ["tabular-nums"] }}>{[who, item.farmerName && item.farmerId ? groupFarmerId(item.farmerId) : null, ...what].filter(Boolean).join(" · ")}</Text>
            {item.helperName || item.helperId ? <Text className={small}>{t("aHelperIs").replace("{name}", item.helperName || groupFarmerId(item.helperId ?? ""))}</Text> : null}
            <Text className={small} style={{ fontVariant: ["tabular-nums"] }}>{formatWhen(item.at, language)}</Text>
          </View>
        );
      }}
    />
  );
}
