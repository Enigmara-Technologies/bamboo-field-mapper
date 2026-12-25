import { Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { formatCount } from "@/lib/field/areas";
import { farmerNeed, networkEarnings, sortNetwork } from "@/lib/field/network";
import { formatMoney, groupFarmerId } from "@/lib/field/rules";
import { activeFarmer, useField } from "@/lib/field/store";
import { refreshNetwork } from "@/lib/field/sync";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });
const notes: Key[] = ["netNote1", "netNote2", "netNote3", "netNote4", "netNote5"];
const needText = { rejected: "needRejected", none: "needNone", pending: "needPending" } as const;

/**
 * What a facilitator or ambassador sees about the farmers they signed up: how many, their clumps, and what
 * those could bring. The figures are the server's; the last ones received stay on the phone for use with no internet.
 */
export default function NetworkScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const field = useField();
  const me = activeFarmer(field);
  const network = me?.network;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const list = useMemo(() => sortNetwork(network?.list ?? []), [network]);
  const isTeam = me?.role === "facilitator" || me?.role === "ambassador";

  const refresh = async () => {
    setBusy(true);
    setFailed(false);
    const result = await refreshNetwork();
    setFailed(result !== "ok");
    setBusy(false);
  };

  useEffect(() => {
    // Opening the page asks for fresh figures; without internet the last ones stay.
    if (isTeam) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id, isTeam]);

  const pay = network ? networkEarnings(network) : null;
  const money = (n: number) => formatMoney(n, network?.currency ?? field.currency);
  const rows: [string, string][] = network && pay
    ? [
        [t("netFarmers"), formatCount(network.farmers)],
        [t("netFarmersActive"), formatCount(network.farmersWithClumps)],
        [t("netRegistered"), formatCount(network.registered)],
        [t("netApproved"), formatCount(network.approved)],
        ...(network.pending ? ([[t("netPending"), formatCount(network.pending)]] as [string, string][]) : []),
        ...(network.rejected ? ([[t("netRejected"), formatCount(network.rejected)]] as [string, string][]) : []),
        [t("netRate"), money(network.directRate)],
        ...(network.supervised
          ? ([
              [t("netTeam"), formatCount(network.supervised.facilitators)],
              [t("netTeamClumps"), formatCount(network.supervised.registered)],
              [t("netTeamRate"), money(network.supervisionRate)],
            ] as [string, string][])
          : []),
        [t("netApprovedPay"), `≈ ${money(pay.approved)}`],
        [t("earningsTotal").replace("{m}", String(network.months)), `≈ ${money(pay.possibleTotal)}`],
      ]
    : [];

  const refreshLine = (
    <View className="mt-inset flex-row items-center gap-item">
      <Text className="flex-1 text-[13px] leading-[18px] text-muted-foreground">
        {failed
          ? t("netFailed")
          : network
            ? t("netUpdated").replace("{t}", new Date(network.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))
            : ""}
      </Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={refresh} className="min-h-[44px] min-w-[44px] flex-row items-center justify-center gap-stack rounded-control bg-secondary px-inset active:opacity-70">
        {busy ? <ActivityIndicator color={c.foreground} /> : <SymbolView {...symbolProps("arrow.clockwise")} size={18} tintColor={c.foreground} />}
        <Text className="text-[15px] font-semibold text-foreground">{t(network ? "netRefresh" : "netRetry")}</Text>
      </Pressable>
    </View>
  );

  const header = !me || !isTeam ? (
    <Text className="text-[17px] leading-[24px] text-foreground">{t("netOnly")}</Text>
  ) : (
    <View>
      {network && pay ? (
        <>
          <Text className="text-[15px] font-semibold text-muted-foreground">{t("netTitle")}</Text>
          <View className="mt-stack flex-row flex-wrap items-baseline gap-stack">
            <Text className="text-[40px] font-bold leading-[48px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>≈ {money(pay.possible)}</Text>
            <Text className="text-[17px] font-semibold text-muted-foreground">{t("earningsMonth")}</Text>
          </View>
          <Text className="mt-inset text-[17px] leading-[24px] text-foreground">{t("netWhy")}</Text>
        </>
      ) : busy ? (
        // The shape of what is coming, while the first answer is on its way.
        <View>
          <View className="h-[20px] w-[180px] rounded-control bg-muted" />
          <View className="mt-item h-[48px] w-[240px] rounded-control bg-muted" />
          <View className="mt-inset h-[72px] rounded-control bg-muted" />
        </View>
      ) : (
        <>
          <Text className="text-[22px] font-bold leading-[28px] text-foreground">{t("netNotYetTitle")}</Text>
          <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("netNotYetBody")}</Text>
        </>
      )}
      {refreshLine}

      <View className="mt-group rounded-card bg-card p-inset">
        <Text className="text-[15px] font-semibold text-muted-foreground">{t("netYourId")}</Text>
        <Text selectable className="mt-inline text-[28px] font-bold leading-[34px] text-foreground" style={{ fontFamily: mono }}>{groupFarmerId(me.id)}</Text>
        <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("netYourIdBody")}</Text>
      </View>

      {rows.length ? (
        <View className="mt-group">
          {rows.map(([label, value], i) => (
            <View key={label}>
              {i ? <View className="h-hairline bg-border" /> : null}
              <View className="min-h-[52px] flex-row items-center gap-item py-stack">
                <Text className="flex-1 text-[17px] leading-[22px] text-foreground">{label}</Text>
                <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View className="mt-group rounded-card bg-secondary p-inset">
        <Text className="text-[17px] font-bold text-foreground">{t("earningsNoteTitle")}</Text>
        {notes.map((key) => (
          <Text key={key} className="mt-stack text-[15px] leading-[21px] text-foreground">{t(key)}</Text>
        ))}
      </View>

      {network ? <Text className="mb-stack mt-group text-[15px] font-semibold text-muted-foreground">{t("netList")}</Text> : null}
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("myNetwork") }} />
      <FlatList
        data={isTeam ? list : []}
        keyExtractor={(f) => f.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
        ListEmptyComponent={
          network && isTeam ? (
            <View>
              <Text className="text-[17px] font-semibold text-foreground">{t("netEmptyTitle")}</Text>
              <Text className="mt-inline text-[15px] leading-[21px] text-muted-foreground">{t("netEmptyBody")}</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const need = farmerNeed(item);
          const n = need === "rejected" ? item.rejected : need === "pending" ? item.pending : 0;
          return (
            <View className="min-h-[64px] flex-row items-center gap-item py-stack">
              <View className="flex-1">
                <Text className="text-[17px] font-semibold text-foreground">{item.name || groupFarmerId(item.id)}</Text>
                <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                  {t("netFarmerLine").replace("{r}", formatCount(item.registered)).replace("{a}", formatCount(item.approved))}
                </Text>
              </View>
              {need ? (
                <View className={need === "pending" ? "rounded-control bg-secondary px-item py-inline" : "rounded-control bg-destructive/10 px-item py-inline"}>
                  <Text className={need === "pending" ? "text-[13px] font-semibold text-foreground" : "text-[13px] font-semibold text-destructive"}>
                    {t(needText[need]).replace("{n}", formatCount(n))}
                  </Text>
                </View>
              ) : (
                <SymbolView {...symbolProps("checkmark.circle.fill")} size={22} tintColor={c.primary} />
              )}
            </View>
          );
        }}
      />
    </View>
  );
}
