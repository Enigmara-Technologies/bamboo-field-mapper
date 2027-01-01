import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminGate, AdminProblemView, AdminSkeleton, AdminStale, Hairline, LinkRow, SectionTitle, useAdminLoad } from "@/components/field/AdminParts";
import { FigureRows } from "@/components/field/HelperParts";
import { MenuAction } from "@/components/field/MenuAction";
import { Text } from "@/components/ui/Text";
import { formatPercent, landRate, network } from "@/lib/field/admin";
import { loadOverview } from "@/lib/field/adminApi";
import { formatCount, formatHa } from "@/lib/field/areas";
import { groupFarmerId } from "@/lib/field/rules";
import { useT } from "@/lib/i18n";

/** One Ambassador's whole team: their own registrations and each of their Facilitators, every farmer counted once. */
export default function AdminTeamScreen() {
  const t = useT();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("aTeam") }} />
      <MenuAction />
      <AdminGate>
        <TeamView />
      </AdminGate>
    </View>
  );
}

function TeamView() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, problem, loading, refreshing, onRefresh, reload } = useAdminLoad(() => loadOverview(), "team");
  const team = useMemo(() => (data ? network(data.helpers).teams.find((x) => x.ambassador.id === id) : undefined), [data, id]);

  if (!data) return loading ? <AdminSkeleton /> : <AdminProblemView problem={problem ?? "failed"} onRetry={reload} />;
  if (!team) return <AdminProblemView problem="unknown" />;
  const a = team.ambassador;
  const inactive = t("aInactive").replace("{d}", String(data.inactiveDays));
  const line = (farmers: number, clumps: number) => t("aHelperLine").replace("{f}", formatCount(farmers)).replace("{c}", formatCount(clumps));

  return (
    <FlatList
      data={team.facilitators}
      keyExtractor={(f) => f.id}
      refreshing={refreshing}
      onRefresh={onRefresh}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      ItemSeparatorComponent={Hairline}
      ListHeaderComponent={
        <View>
          <AdminStale problem={problem} />
          <Text className="text-[15px] font-semibold text-muted-foreground">{t("ambassador")} · {groupFarmerId(a.id)}</Text>
          <Text className="mt-inline text-[28px] font-bold leading-[34px] text-foreground">{a.name || groupFarmerId(a.id)}</Text>
          {a.place ? <Text className="text-[15px] leading-[21px] text-muted-foreground">{a.place}</Text> : null}
          {a.inactive ? <Text className="mt-inline text-[15px] leading-[21px] text-destructive">{inactive}</Text> : null}

          <SectionTitle>{t("aWholeTeam")}</SectionTitle>
          <FigureRows
            rows={[
              [t("aFarmers"), formatCount(team.total.farmers)],
              [t("aWithLand"), `${formatCount(team.total.farmersWithLand)} (${formatPercent(landRate(team.total.farmers, team.total.farmersWithLand))})`],
              [t("hPlots"), formatCount(team.total.plots)],
              [t("hHectares"), formatHa(team.total.areaM2)],
              [t("hRegistered"), formatCount(team.total.clumps.registered)],
              [t("hApproved"), formatCount(team.total.clumps.approved)],
              [t("aStWaiting"), formatCount(team.total.clumps.pending)],
              [t("hRejected"), formatCount(team.total.clumps.rejected)],
            ]}
          />
          <SectionTitle>{t("aDirect")}</SectionTitle>
          <LinkRow
            testID="team-direct"
            title={t("aDirectFarmers")}
            sub={line(a.farmers, a.clumps.registered)}
            onPress={() => router.push({ pathname: "/admin-farmers", params: { helper: a.id, helperName: a.name ?? "" } })}
          />
          <SectionTitle>{t("aFacilitators")}</SectionTitle>
        </View>
      }
      ListEmptyComponent={<Text className="text-[15px] leading-[21px] text-muted-foreground">{t("aNoFacilitators")}</Text>}
      renderItem={({ item }) => (
        <LinkRow
          testID={`team-facilitator-${item.id}`}
          title={item.name || groupFarmerId(item.id)}
          sub={item.inactive ? `${line(item.farmers, item.clumps.registered)}\n${inactive}` : line(item.farmers, item.clumps.registered)}
          onPress={() => router.push({ pathname: "/admin-farmers", params: { helper: item.id, helperName: item.name ?? "" } })}
        />
      )}
    />
  );
}
