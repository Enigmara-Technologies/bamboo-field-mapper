import { Stack, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { EstimateBadge, EstimateCard, FigureRows, IncentiveNote, NoFigures, useTotalRows } from "@/components/field/HelperParts";
import { Text } from "@/components/ui/Text";
import { formatCount } from "@/lib/field/areas";
import { estimate, sumFacilitators } from "@/lib/field/helper";
import { formatMoney } from "@/lib/field/rules";
import { useHelperFresh } from "@/lib/field/useHelperFresh";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/**
 * An Ambassador's Facilitators: the estimated supervision for every clump their people registered, one line each,
 * the sums over all of them, and what BST has recorded.
 */
export default function HelperFacilitatorsScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { dashboard: d, refreshing, onRefresh } = useHelperFresh();
  const totalRows = useTotalRows();
  const list = d?.facilitators ?? null;
  const money = (n: number) => formatMoney(n, d?.currency ?? "PHP");
  const sum = list ? sumFacilitators(list) : null;
  const est = d && sum ? estimate(sum.totals.clumps, d.rates.supervision, d.paymentMonths) : null;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("hMyFacilitators") }} />
      <MenuAction />
      {!d || !list || !sum ? (
        <NoFigures />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(f) => f.id}
          refreshing={refreshing}
          onRefresh={onRefresh}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={
            list.length ? (
              <View>
                {est ? (
                  <EstimateCard
                    testID="estimate"
                    title={t("hEstSupervision")}
                    amount={money(est.monthly)}
                    calc={t("hEstCalc").replace("{c}", formatCount(est.clumps)).replace("{r}", money(est.rate))}
                    total={est.total != null && d.paymentMonths != null ? t("hEstTotal").replace("{a}", money(est.total)).replace("{m}", String(d.paymentMonths)) : undefined}
                    counts={est}
                  />
                ) : null}
                <Text className="mb-inline mt-group text-[15px] font-semibold text-muted-foreground">{t("hFacSummary")}</Text>
                <FigureRows rows={[...totalRows(sum.totals), [t("hSupervisionEarned"), money(sum.supervisionEarned)]]} />
                <View className="mt-inset">
                  <IncentiveNote />
                </View>
                <View className="mb-inline mt-group flex-row items-center gap-item">
                  <Text className="flex-1 text-[15px] font-semibold text-muted-foreground">{t("hEstPerFac")}</Text>
                  {est ? <EstimateBadge /> : null}
                </View>
              </View>
            ) : undefined
          }
          ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
          ListEmptyComponent={<Text className="text-[17px] leading-[24px] text-foreground">{t("hNoFacilitators")}</Text>}
          // The note stands under the amounts in the list too.
          ListFooterComponent={list.length ? <View className="mt-inset"><IncentiveNote /></View> : undefined}
          renderItem={({ item }) => {
            const mine = estimate(item.totals.clumps, d.rates.supervision, d.paymentMonths);
            return (
              <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/helper-people", params: { f: item.id } })} className="min-h-[72px] flex-row items-center gap-item py-stack active:bg-secondary">
                <View className="flex-1">
                  <Text className="text-[17px] font-semibold text-foreground">{item.name || item.id}</Text>
                  {item.place ? <Text className="text-[15px] leading-[21px] text-muted-foreground">{item.place}</Text> : null}
                  <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                    {t("hFacLine").replace("{n}", formatCount(item.totals.people)).replace("{c}", formatCount(item.totals.clumps.registered)).replace("{a}", formatCount(item.totals.clumps.approved))}
                  </Text>
                  {mine && item.supervisionEarned > 0 ? (
                    <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{t("hRecordedLine").replace("{a}", money(item.supervisionEarned))}</Text>
                  ) : null}
                  {item.eligible ? null : <Text className="text-[13px] font-semibold leading-[18px] text-destructive">{t("hCodesOff")}</Text>}
                </View>
                <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{money(mine ? mine.monthly : item.supervisionEarned)}</Text>
                <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}
