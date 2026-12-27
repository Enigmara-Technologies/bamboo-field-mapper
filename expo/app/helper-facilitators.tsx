import { Stack, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FigureRows, IncentiveNote, NoFigures, useTotalRows } from "@/components/field/HelperParts";
import { Text } from "@/components/ui/Text";
import { formatCount } from "@/lib/field/areas";
import { sumFacilitators } from "@/lib/field/helper";
import { useHelper } from "@/lib/field/helperSession";
import { formatMoney } from "@/lib/field/rules";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** An Ambassador's Facilitators: one line each, the sums over all of them, and what supervision has brought. */
export default function HelperFacilitatorsScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { dashboard: d } = useHelper();
  const totalRows = useTotalRows();
  const list = d?.facilitators ?? null;
  const money = (n: number) => formatMoney(n, d?.currency ?? "PHP");

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("hMyFacilitators") }} />
      {!d || !list ? (
        <NoFigures />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(f) => f.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={
            list.length ? (
              <View>
                <Text className="mb-inline text-[15px] font-semibold text-muted-foreground">{t("hFacSummary")}</Text>
                <FigureRows rows={[...totalRows(sumFacilitators(list).totals), [t("hSupervisionEarned"), money(sumFacilitators(list).supervisionEarned)]]} />
                <View className="mb-group mt-inset">
                  <IncentiveNote />
                </View>
              </View>
            ) : undefined
          }
          ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
          ListEmptyComponent={<Text className="text-[17px] leading-[24px] text-foreground">{t("hNoFacilitators")}</Text>}
          // The note stands under the amounts in the list too.
          ListFooterComponent={list.length ? <View className="mt-inset"><IncentiveNote /></View> : undefined}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/helper-people", params: { f: item.id } })} className="min-h-[72px] flex-row items-center gap-item py-stack active:bg-secondary">
              <View className="flex-1">
                <Text className="text-[17px] font-semibold text-foreground">{item.name || item.id}</Text>
                {item.place ? <Text className="text-[15px] leading-[21px] text-muted-foreground">{item.place}</Text> : null}
                <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                  {t("hFacLine").replace("{n}", formatCount(item.totals.people)).replace("{c}", formatCount(item.totals.clumps.registered))}
                </Text>
                {item.eligible ? null : <Text className="text-[13px] font-semibold leading-[18px] text-destructive">{t("hCodesOff")}</Text>}
              </View>
              <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{money(item.supervisionEarned)}</Text>
              <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
