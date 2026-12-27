import { Stack } from "expo-router";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FigureRows, IncentiveNote, NoFigures, PersonRow } from "@/components/field/HelperParts";
import { Text } from "@/components/ui/Text";
import { useHelper } from "@/lib/field/helperSession";
import { formatMoney } from "@/lib/field/rules";
import { useT } from "@/lib/i18n";

const section = "mb-inline mt-group text-[15px] font-semibold text-muted-foreground";

/**
 * A helper's incentives, exactly as the back office recorded them. Nothing here is worked out on the phone,
 * and clump counts are never turned into money.
 */
export default function HelperIncentivesScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { dashboard: d } = useHelper();
  const people = useMemo(() => [...(d?.people ?? [])].sort((a, b) => b.earned - a.earned || a.name.localeCompare(b.name)), [d]);
  const money = (n: number) => formatMoney(n, d?.currency ?? "PHP");

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("hMyIncentives") }} />
      {!d ? (
        <NoFigures />
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => p.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={
            <View>
              <Text className="mb-inline text-[15px] font-semibold text-muted-foreground">{t("hDirect")}</Text>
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
              <View className="mt-inset">
                <IncentiveNote />
              </View>
              {people.length ? <Text className={section}>{t("hPerPerson")}</Text> : null}
            </View>
          }
          ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
          renderItem={({ item }) => <PersonRow person={item} trailing={money(item.earned)} />}
          // The note stands under the amounts in the list too.
          ListFooterComponent={people.length ? <View className="mt-inset"><IncentiveNote /></View> : undefined}
        />
      )}
    </View>
  );
}
