import { Stack, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { EstimateCard, FigureRows, NoFigures, PersonRow, useTotalRows } from "@/components/field/HelperParts";
import { Text } from "@/components/ui/Text";
import { formatCount } from "@/lib/field/areas";
import { estimate, sortPeople } from "@/lib/field/helper";
import { formatMoney } from "@/lib/field/rules";
import { useHelperFresh } from "@/lib/field/useHelperFresh";
import { useT } from "@/lib/i18n";

/** The people a helper registered, those who need support first. With `f`: the people of one of an Ambassador's Facilitators. */
export default function HelperPeopleScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { dashboard, refreshing, onRefresh } = useHelperFresh();
  const { f } = useLocalSearchParams<{ f?: string }>();
  const totalRows = useTotalRows();
  const sub = f ? dashboard?.facilitators?.find((x) => x.id === f) : undefined;
  const source = f ? sub : dashboard;
  const list = useMemo(() => sortPeople(source?.people ?? []), [source]);
  const totals = sub ? sub.totals : dashboard?.direct;
  // Own people count at the direct rate; a Facilitator's people bring the Ambassador the supervision rate.
  const est = dashboard && totals ? estimate(totals.clumps, sub ? dashboard.rates.supervision : dashboard.rates.direct, dashboard.paymentMonths) : null;
  const money = (n: number) => formatMoney(n, dashboard?.currency ?? "PHP");
  const title = sub ? t("hPeopleOf").replace("{name}", sub.name || sub.id) : t("hMyPeople");

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title }} />
      <MenuAction />
      {!source || !totals ? (
        <NoFigures />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          refreshing={refreshing}
          onRefresh={onRefresh}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={
            <View>
              {est ? (
                <View className="mb-inset">
                  <EstimateCard
                    testID="estimate"
                    title={t(sub ? "hEstSupervision" : "hEstMonthly")}
                    amount={money(est.monthly)}
                    calc={t("hEstCalc").replace("{c}", formatCount(est.clumps)).replace("{r}", money(est.rate))}
                    counts={est}
                  />
                </View>
              ) : null}
              <FigureRows rows={totalRows(totals)} />
              {list.length ? <Text className="mb-stack mt-group text-[15px] font-semibold text-muted-foreground">{sub ? title : t("hPeopleList")}</Text> : null}
              {list.length < totals.people && list.length ? (
                <Text className="mb-stack text-[13px] leading-[18px] text-muted-foreground">{t("hLatest").replace("{n}", String(list.length))}</Text>
              ) : null}
            </View>
          }
          ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
          ListEmptyComponent={
            <View className="mt-group">
              <Text className="text-[17px] font-semibold text-foreground">{t("hNoPeopleTitle")}</Text>
              {sub ? undefined : <Text className="mt-inline text-[15px] leading-[21px] text-muted-foreground">{t("hNoPeopleBody")}</Text>}
            </View>
          }
          renderItem={({ item }) => <PersonRow person={item} />}
        />
      )}
    </View>
  );
}
