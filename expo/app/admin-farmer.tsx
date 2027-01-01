import { Stack, useLocalSearchParams } from "expo-router";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminGate, AdminProblemView, AdminSkeleton, AdminStale, Hairline, SectionTitle, useAdminLoad } from "@/components/field/AdminParts";
import { FigureRows } from "@/components/field/HelperParts";
import { MenuAction } from "@/components/field/MenuAction";
import { Text } from "@/components/ui/Text";
import { formatWhen, statusKey } from "@/lib/field/admin";
import { loadFarmer } from "@/lib/field/adminApi";
import { formatCount, formatHa } from "@/lib/field/areas";
import { groupFarmerId } from "@/lib/field/rules";
import { useField } from "@/lib/field/store";
import { useT } from "@/lib/i18n";

/** One farmer's land as the back office holds it: every plot and the single clumps. Read only: nothing is changed or deleted here. */
export default function AdminFarmerScreen() {
  const t = useT();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("aFarmerTitle") }} />
      <MenuAction />
      <AdminGate>
        <FarmerView />
      </AdminGate>
    </View>
  );
}

function FarmerView() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const language = useField().settings.language === "fil" ? "fil" : "en";
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const { data, problem, loading, refreshing, onRefresh, reload } = useAdminLoad(() => loadFarmer(id), id);
  if (!data) return loading ? <AdminSkeleton /> : <AdminProblemView problem={problem ?? "failed"} onRetry={reload} />;
  const s = data.singleClumps;
  const status = (v: string) => {
    const key = statusKey(v);
    return key ? t(key) : v;
  };
  const small = "text-[15px] leading-[21px] text-muted-foreground";

  return (
    <FlatList
      data={data.plots}
      keyExtractor={(p) => `${p.plotNumber}-${p.revision}`}
      refreshing={refreshing}
      onRefresh={onRefresh}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      ItemSeparatorComponent={Hairline}
      ListHeaderComponent={
        <View>
          <AdminStale problem={problem} />
          <Text className="text-[15px] font-semibold text-muted-foreground">{groupFarmerId(data.id)}</Text>
          <Text className="mt-inline text-[28px] font-bold leading-[34px] text-foreground">{data.name || groupFarmerId(data.id)}</Text>
          <SectionTitle>{t("aSingleClumps")}</SectionTitle>
          <FigureRows
            rows={[
              [t("hRegistered"), formatCount(s.registered)],
              [t("hApproved"), formatCount(s.approved)],
              [t("aStWaiting"), formatCount(s.pending)],
              [t("hRejected"), formatCount(s.rejected)],
            ]}
          />
          {s.firstAt ? <Text className={`mt-stack ${small}`}>{t("aFirstLast").replace("{a}", formatWhen(s.firstAt, language, false)).replace("{b}", formatWhen(s.lastAt ?? s.firstAt, language, false))}</Text> : null}
          <SectionTitle>{t("plots")}</SectionTitle>
        </View>
      }
      ListEmptyComponent={<Text className="text-[15px] leading-[21px] text-muted-foreground">{t("aNoPlots")}</Text>}
      renderItem={({ item }) => (
        <View testID={`plot-${item.plotNumber}`} className="py-item">
          <View className="flex-row items-center gap-item">
            <Text className="flex-1 text-[17px] font-semibold leading-[22px] text-foreground">{t("aPlotN").replace("{n}", String(item.plotNumber))}</Text>
            <Text className="text-[15px] font-semibold text-foreground">{status(item.status)}</Text>
          </View>
          <Text className={small} style={{ fontVariant: ["tabular-nums"] }}>{t("aPlotLine").replace("{h}", formatHa(item.areaM2)).replace("{c}", formatCount(item.clumps)).replace("{r}", String(item.revision))}</Text>
          <Text className={small} style={{ fontVariant: ["tabular-nums"] }}>{t("aDrawn").replace("{t}", formatWhen(item.drawnAt, language))}</Text>
          <Text className={small} style={{ fontVariant: ["tabular-nums"] }}>{t("aReceived").replace("{t}", formatWhen(item.receivedAt, language))}</Text>
          {item.changedAt && item.changedAt !== item.receivedAt ? <Text className={small} style={{ fontVariant: ["tabular-nums"] }}>{t("aChanged").replace("{t}", formatWhen(item.changedAt, language))}</Text> : null}
        </View>
      )}
    />
  );
}
