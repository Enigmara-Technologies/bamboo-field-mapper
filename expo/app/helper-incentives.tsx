import { Stack } from "expo-router";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { EstimateBadge, EstimateCard, FigureRows, IncentiveNote, NoFigures, PersonRow } from "@/components/field/HelperParts";
import { Text } from "@/components/ui/Text";
import { formatCount } from "@/lib/field/areas";
import { dashboardEstimate, estimate, type Estimate } from "@/lib/field/helper";
import { formatMoney } from "@/lib/field/rules";
import { useHelperFresh } from "@/lib/field/useHelperFresh";
import { useT } from "@/lib/i18n";

const section = "mb-inline mt-group text-[15px] font-semibold text-muted-foreground";

/**
 * A helper's incentives: first the estimate for every clump their people registered, approved or not, at BST's rate;
 * then, apart from it, what the back office has recorded and paid, exactly as it sends it.
 */
export default function HelperIncentivesScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { dashboard: d, loadedAt, refreshing, onRefresh } = useHelperFresh();
  // Whoever brings the most comes first.
  const people = useMemo(() => [...(d?.people ?? [])].sort((a, b) => b.registered - a.registered || a.name.localeCompare(b.name)), [d]);
  const money = (n: number) => formatMoney(n, d?.currency ?? "PHP");
  const est = d ? dashboardEstimate(d) : null;
  const calc = (e: Estimate) => t("hEstCalc").replace("{c}", formatCount(e.clumps)).replace("{r}", money(e.rate));

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("hMyIncentives") }} />
      <MenuAction />
      {!d ? (
        <NoFigures />
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => p.id}
          refreshing={refreshing}
          onRefresh={onRefresh}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={
            <View>
              {est ? (
                <EstimateCard
                  testID="estimate"
                  title={t("hEstMonthly")}
                  amount={money(est.monthly)}
                  calc={est.supervision ? undefined : calc(est.direct)}
                  rows={est.supervision ? [[t("hDirect"), calc(est.direct), money(est.direct.monthly)], [t("hSupervision"), calc(est.supervision), money(est.supervision.monthly)]] : undefined}
                  total={est.total != null && d.paymentMonths != null ? t("hEstTotal").replace("{a}", money(est.total)).replace("{m}", String(d.paymentMonths)) : undefined}
                  counts={est}
                />
              ) : null}
              <Text className="mt-stack text-[13px] leading-[18px] text-muted-foreground">
                {t("netUpdated").replace("{t}", new Date(loadedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}
              </Text>
              <View className="mt-inset">
                <IncentiveNote />
              </View>

              <Text className="mt-group text-[20px] font-bold leading-[26px] text-foreground">{t("hRecorded")}</Text>
              <Text className={section}>{t("hDirect")}</Text>
              <FigureRows rows={[[t("hAccrued"), money(d.commission.direct.accrued)], [t("hPaid"), money(d.commission.direct.paid)]]} />
              {d.rates.direct != null && d.paymentMonths != null ? (
                <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("hRate").replace("{a}", money(d.rates.direct)).replace("{m}", String(d.paymentMonths))}</Text>
              ) : null}
              {d.role === "ambassador" ? (
                <>
                  <Text className={section}>{t("hSupervision")}</Text>
                  <FigureRows rows={[[t("hAccrued"), money(d.commission.supervision.accrued)], [t("hPaid"), money(d.commission.supervision.paid)]]} />
                  {d.rates.supervision != null ? (
                    <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("hRateSup").replace("{a}", money(d.rates.supervision))}</Text>
                  ) : null}
                </>
              ) : null}
              <View className="mt-group">
                <FigureRows
                  rows={[
                    [t("hThisMonth"), money(d.commission.thisMonth)],
                    ...(d.role === "ambassador" ? ([[t("hTotal"), money(d.commission.total)]] as [string, string][]) : []),
                  ]}
                />
              </View>
              {people.length ? (
                <View className="mb-inline mt-group flex-row items-center gap-item">
                  <Text className="flex-1 text-[15px] font-semibold text-muted-foreground">{t("hPerPerson")}</Text>
                  {est ? <EstimateBadge /> : null}
                </View>
              ) : null}
            </View>
          }
          ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
          renderItem={({ item }) => {
            const mine = estimate(item, d.rates.direct, d.paymentMonths);
            return (
              <PersonRow
                person={item}
                trailing={money(mine ? mine.monthly : item.earned)}
                note={mine && item.earned > 0 ? t("hRecordedLine").replace("{a}", money(item.earned)) : undefined}
              />
            );
          }}
          // The note stands under the amounts in the list too.
          ListFooterComponent={people.length ? <View className="mt-inset"><IncentiveNote /></View> : undefined}
        />
      )}
    </View>
  );
}
