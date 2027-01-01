import { Stack, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Linking, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminGate, AdminProblemView, AdminSkeleton, AdminStale, Hairline, LinkRow, SectionTitle, useAdminLoad } from "@/components/field/AdminParts";
import { FigureRows } from "@/components/field/HelperParts";
import { MenuAction } from "@/components/field/MenuAction";
import { DateField } from "@/components/native/DateField";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { dayOf, daysOk, formatPercent, formatWhen, landRate, network, type Days, type HelperStat, type Recent, type Team } from "@/lib/field/admin";
import { loadOverview } from "@/lib/field/adminApi";
import { formatCount, formatHa } from "@/lib/field/areas";
import { groupFarmerId } from "@/lib/field/rules";
import { useField } from "@/lib/field/store";
import { useT } from "@/lib/i18n";

// Where BST's admins inspect and approve. The app only reads; approving stays on the website.
const INSPECT = "https://www.bamboosynergytec.com/admin";
const tab = { fontVariant: ["tabular-nums" as const] };

type Item = { key: string; team?: Team; loose?: HelperStat; title?: string };

/** BST's admins: the whole field network at a glance. Read only, needs internet, nothing is kept on the phone. */
export default function AdminScreen() {
  const t = useT();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("aTitle") }} />
      <MenuAction />
      <AdminGate>
        <Overview />
      </AdminGate>
    </View>
  );
}

function Overview() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const language = useField().settings.language === "fil" ? "fil" : "en";
  // The days the admin chose, and the ones being chosen before "Show".
  const [days, setDays] = useState<Days>({});
  const [picking, setPicking] = useState<{ from: Date; to: Date } | null>(null);
  const { data, problem, loading, refreshing, onRefresh, reload } = useAdminLoad(() => loadOverview(days), `${days.from ?? ""}|${days.to ?? ""}`);
  const net = useMemo(() => (data ? network(data.helpers) : null), [data]);

  if (!data || !net) return loading ? <AdminSkeleton /> : <AdminProblemView problem={problem ?? "failed"} onRetry={reload} />;

  const x = data.totals;
  const items: Item[] = [
    ...net.teams.map((team) => ({ key: team.ambassador.id, team })),
    ...(net.unsupervised.length ? [{ key: "loose-title", title: t("aUnsupervised") }] : []),
    ...net.unsupervised.map((loose) => ({ key: loose.id, loose })),
  ];
  const recentRow = (name: string, r: Recent) => (
    <View className="min-h-[44px] flex-row items-center gap-item">
      <Text className="flex-1 text-[17px] leading-[22px] text-foreground">{name}</Text>
      {[r.registrations, r.plots, r.clumps].map((n, i) => (
        <Text key={i} className="w-[72px] text-right text-[17px] font-bold text-foreground" style={tab}>{formatCount(n)}</Text>
      ))}
    </View>
  );
  const choosing = picking ? { from: dayOf(picking.from), to: dayOf(picking.to) } : null;

  const header = (
    <View>
      <AdminStale problem={problem} />
      <Text className="text-[15px] font-semibold text-muted-foreground">{t("aFarmers")}</Text>
      <Text testID="admin-farmers-total" className="text-[44px] font-bold leading-[54px] text-foreground" style={tab}>{formatCount(x.farmers)}</Text>
      <Text className="text-[15px] leading-[21px] text-muted-foreground" style={tab}>
        {t("aWithLandRate").replace("{n}", formatCount(x.farmersWithLand)).replace("{p}", formatPercent(landRate(x.farmers, x.farmersWithLand)))}
      </Text>

      <View className="mt-group">
        <LinkRow testID="admin-to-farmers" icon="person.2" title={t("aAllFarmers")} onPress={() => router.push("/admin-farmers")} />
        <Hairline />
        <LinkRow testID="admin-to-members" icon="person.3" title={t("aMembers")} onPress={() => router.push("/admin-members")} />
        <Hairline />
        <LinkRow testID="admin-to-activity" icon="clock" title={t("aActivity")} onPress={() => router.push("/admin-activity")} />
        <Hairline />
        <LinkRow testID="admin-to-alerts" icon="bell.badge" title={t("aAlerts")} onPress={() => router.push("/admin-alerts")} />
      </View>

      <SectionTitle>{t("aRecent")}</SectionTitle>
      <View className="flex-row items-center gap-item">
        <View className="flex-1" />
        {[t("aColPeople"), t("hPlots"), t("aColClumps")].map((name) => (
          <Text key={name} className="w-[72px] text-right text-[13px] font-semibold text-muted-foreground">{name}</Text>
        ))}
      </View>
      {recentRow(t("aToday"), data.recent.today)}
      <Hairline />
      {recentRow(t("aDays7"), data.recent.days7)}
      <Hairline />
      {recentRow(t("aDays30"), data.recent.days30)}
      {data.period ? (
        <>
          <Hairline />
          <View testID="admin-period">{recentRow(t("aChosenDays"), data.period)}</View>
        </>
      ) : null}
      {picking && choosing ? (
        <View className="mt-stack">
          <DateField label={t("aFrom")} value={picking.from} onChange={(from) => setPicking({ ...picking, from })} />
          <DateField label={t("aTo")} value={picking.to} onChange={(to) => setPicking({ ...picking, to })} />
          {daysOk(choosing) ? null : <Text className="text-[15px] leading-[21px] text-destructive">{t("aDaysWrong")}</Text>}
          <View className="mt-stack flex-row gap-item">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !daysOk(choosing) }}
              disabled={!daysOk(choosing)}
              onPress={() => {
                setDays(choosing);
                setPicking(null);
              }}
              className={daysOk(choosing) ? "min-h-[48px] flex-1 items-center justify-center rounded-control bg-primary px-4 active:opacity-80" : "min-h-[48px] flex-1 items-center justify-center rounded-control bg-primary px-4 opacity-40"}
            >
              <Text className="text-[17px] font-bold text-primary-foreground">{t("aShow")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setPicking(null)} className="min-h-[48px] flex-1 items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
              <Text className="text-[17px] font-semibold text-foreground">{t("cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="mt-stack flex-row gap-item">
          <Pressable accessibilityRole="button" onPress={() => setPicking({ from: new Date(), to: new Date() })} className="min-h-[48px] flex-1 items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
            <Text className="text-[17px] font-semibold text-foreground">{t("aChooseDays")}</Text>
          </Pressable>
          {days.from || days.to ? (
            <Pressable accessibilityRole="button" onPress={() => setDays({})} className="min-h-[48px] flex-1 items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
              <Text className="text-[17px] font-semibold text-foreground">{t("aClearDays")}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <Text className="mt-stack text-[13px] leading-[18px] text-muted-foreground">{t("aDaysNote")}</Text>

      <SectionTitle>{t("aWaitingTitle")}</SectionTitle>
      <FigureRows
        rows={[
          [t("aColClumps"), formatCount(data.waiting.clumps)],
          [t("aOverdue").replace("{d}", String(data.waitingDays)), formatCount(data.waiting.clumpsOverdue)],
          [t("hPlots"), formatCount(data.waiting.plots)],
          [t("aOverduePlots").replace("{d}", String(data.waitingDays)), formatCount(data.waiting.plotsOverdue)],
        ]}
      />
      <Pressable
        accessibilityRole="link"
        onPress={() => Linking.openURL(INSPECT).catch(() => toast.show({ message: t("linkFailed") }))}
        className="mt-stack min-h-[48px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70"
      >
        <Text className="text-[17px] font-semibold text-foreground">{t("aInspect")}</Text>
      </Pressable>

      <SectionTitle>{t("aTotals")}</SectionTitle>
      <FigureRows
        rows={[
          [t("aAmbassadors"), formatCount(x.ambassadors)],
          [t("aFacilitators"), formatCount(x.facilitators)],
          [t("hPlots"), formatCount(x.plots)],
          [t("hHectares"), formatHa(x.areaM2)],
          [t("hRegistered"), formatCount(x.clumps.registered)],
          [t("hApproved"), formatCount(x.clumps.approved)],
          [t("aStWaiting"), formatCount(x.clumps.pending)],
          [t("hRejected"), formatCount(x.clumps.rejected)],
          [t("aTemporary"), formatCount(x.temporaryIds)],
          [t("aInactiveHelpers").replace("{d}", String(data.inactiveDays)), formatCount(x.inactiveHelpers)],
        ]}
      />
      <Hairline />
      <LinkRow testID="admin-no-helper" title={t("aNoHelper")} value={formatCount(x.farmersWithoutHelper)} onPress={() => router.push({ pathname: "/admin-farmers", params: { helper: "none" } })} />

      <SectionTitle>{t("aNetwork")}</SectionTitle>
      {net.teams.length ? null : <Text className="text-[15px] leading-[21px] text-muted-foreground">{t("aNoAmbassadors")}</Text>}
    </View>
  );

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.key}
      refreshing={refreshing}
      onRefresh={onRefresh}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      ListHeaderComponent={header}
      ListFooterComponent={data.generatedAt ? <Text className="mt-group text-[13px] leading-[18px] text-muted-foreground">{t("aAsOf").replace("{t}", formatWhen(data.generatedAt, language))}</Text> : undefined}
      ItemSeparatorComponent={Hairline}
      renderItem={({ item }) => {
        if (item.title) return <Text className="mt-inset text-[15px] font-semibold text-muted-foreground">{item.title}</Text>;
        const h = item.team?.ambassador ?? item.loose!;
        const sum = item.team?.total ?? h;
        const line = t(item.team ? "aTeamLine" : "aHelperLine").replace("{f}", formatCount(sum.farmers)).replace("{c}", formatCount(sum.clumps.registered));
        return (
          <LinkRow
            testID={`admin-helper-${h.id}`}
            title={h.name || groupFarmerId(h.id)}
            sub={h.inactive ? `${line}\n${t("aInactive").replace("{d}", String(data.inactiveDays))}` : line}
            onPress={() =>
              item.team
                ? router.push({ pathname: "/admin-team", params: { id: h.id } })
                : router.push({ pathname: "/admin-farmers", params: { helper: h.id, helperName: h.name ?? "" } })
            }
          />
        );
      }}
    />
  );
}
