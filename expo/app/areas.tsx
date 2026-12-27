import { Stack, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { Text } from "@/components/ui/Text";
import { formatCount, formatHa, livePlots } from "@/lib/field/areas";
import { DEFAULT_RATE_PER_CLUMP, estimateEarnings, formatMoney } from "@/lib/field/rules";
import { useField } from "@/lib/field/store";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** Every plot the signed-in farmer has drawn, numbered by the app. */
export default function PlotsScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const field = useField();
  const plots = livePlots(field.areas, field.settings.farmerId);
  const rate = field.ratePerClump ?? DEFAULT_RATE_PER_CLUMP;
  const money = (clumps: number) => formatMoney(estimateEarnings(clumps, rate, field.paymentMonths).monthly, field.currency);
  const clumps = plots.reduce((n, a) => n + a.cells.length, 0);
  const ground = plots.reduce((n, a) => n + a.areaM2, 0);

  const draw = (
    <Pressable accessibilityRole="button" onPress={() => router.push("/area")} className="min-h-[60px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4 active:opacity-80">
      <SymbolView {...symbolProps("plus")} size={22} tintColor={c.primaryForeground} />
      <Text className="text-[17px] font-bold text-primary-foreground">{t("drawPlot")}</Text>
    </Pressable>
  );

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("plots") }} />
      <MenuAction />
      <FlatList
        data={plots}
        keyExtractor={(a) => a.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24, flexGrow: 1 }}
        ListHeaderComponent={
          plots.length ? (
            <View className="pb-inset">
              <Text className="text-[17px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {t("plotsTotal").replace("{p}", String(plots.length)).replace("{h}", formatHa(ground)).replace("{c}", formatCount(clumps))}
              </Text>
              <Text className="mt-inline text-[15px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>≈ {t("perMonth").replace("{a}", money(clumps))}</Text>
            </View>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
        ListEmptyComponent={
          <View className="flex-1 justify-center">
            <Text className="text-[22px] font-bold text-foreground">{t("plotsEmptyTitle")}</Text>
            <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("plotsEmptyBody")}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("plot").replace("{n}", String(item.number))}
            onPress={() => router.push({ pathname: "/area", params: { id: item.id } })}
            className="min-h-[84px] flex-row items-center gap-item py-item active:opacity-70"
          >
            <View className="h-[56px] w-[56px] items-center justify-center rounded-control bg-primary">
              <Text className="text-[22px] font-bold text-primary-foreground" style={{ fontVariant: ["tabular-nums"] }}>{item.number}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-[17px] font-bold text-foreground">{t("plot").replace("{n}", String(item.number))}</Text>
              <Text className="text-[15px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {t("hectares").replace("{h}", formatHa(item.areaM2))} · {t("clumpsCount").replace("{n}", formatCount(item.cells.length))}
              </Text>
              <Text className="text-[15px] font-semibold text-primary" style={{ fontVariant: ["tabular-nums"] }}>≈ {t("perMonth").replace("{a}", money(item.cells.length))}</Text>
              <Text className={item.sync === "sent" ? "text-[13px] font-semibold text-primary" : "text-[13px] font-semibold text-foreground"}>
                {item.sync === "sent" ? t("sent") : item.sentCells != null ? t("plotChanged") : t("waiting")}
              </Text>
              {item.refused ? <Text className="text-[13px] font-semibold text-destructive">{t("plotRefused").replace("{n}", String(item.refused))}</Text> : null}
            </View>
            <SymbolView {...symbolProps("chevron.right")} size={20} tintColor={c.mutedForeground} />
          </Pressable>
        )}
      />
      <View className="border-t-hairline border-border bg-background px-margin pt-item" style={{ paddingBottom: insets.bottom + 16 }}>{draw}</View>
    </View>
  );
}
