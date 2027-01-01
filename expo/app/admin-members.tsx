import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminGate, AdminProblemView, AdminSkeleton, Hairline, useAdminPages } from "@/components/field/AdminParts";
import { MenuAction } from "@/components/field/MenuAction";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { formatWhen, type MemberRow } from "@/lib/field/admin";
import { loadMembers } from "@/lib/field/adminApi";
import { formatCount } from "@/lib/field/areas";
import { groupFarmerId } from "@/lib/field/rules";
import { useField } from "@/lib/field/store";
import { useT } from "@/lib/i18n";
import { useThemeColors } from "@/lib/theme";

/** The Facilitators, Ambassadors and other team members BST invited. A list of its own, apart from the farmers. */
export default function AdminMembersScreen() {
  const t = useT();
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: t("aMembers") }} />
        <MenuAction />
        <AdminGate>
          <Members />
        </AdminGate>
      </View>
    </KeyboardAvoidingView>
  );
}

function Members() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const language = useField().settings.language === "fil" ? "fil" : "en";
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 400);
    return () => clearTimeout(timer);
  }, [typed]);
  const { page, busy, problem, refreshing, onRefresh, more, retry } = useAdminPages<MemberRow>((limit, offset) => loadMembers(search, limit, offset), search);
  const role = (r: string) => (r === "facilitator" || r === "ambassador" ? t(r) : r || t("aMember"));
  const small = "text-[15px] leading-[21px] text-muted-foreground";

  return (
    <FlatList
      data={page.rows}
      keyExtractor={(r) => r.id}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onEndReached={more}
      onEndReachedThreshold={0.6}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      ItemSeparatorComponent={Hairline}
      ListHeaderComponent={
        <View className="mb-stack">
          <Input value={typed} onChangeText={(v) => setTyped(v.slice(0, 80))} accessibilityLabel={t("aSearchMembers")} placeholder={t("aSearchMembers")} placeholderTextColor={c.mutedForeground} autoCapitalize="none" autoCorrect={false} returnKeyType="search" className="min-h-[52px] text-[17px]" />
          {busy === "first" || (problem && !page.rows.length) ? null : (
            <Text testID="members-count" className="mt-item text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{t("aMemberCount").replace("{n}", formatCount(page.total))}</Text>
          )}
        </View>
      }
      ListEmptyComponent={busy === "first" ? <AdminSkeleton /> : problem ? <AdminProblemView problem={problem} onRetry={retry} /> : <Text className="mt-inset text-[17px] leading-[24px] text-foreground">{t("aNoMembers")}</Text>}
      ListFooterComponent={busy === "more" ? <ActivityIndicator style={{ marginTop: 16 }} color={c.mutedForeground} /> : problem && page.rows.length ? <AdminProblemView problem={problem} onRetry={retry} /> : undefined}
      renderItem={({ item }) => (
        <View testID={`member-${item.id}`} className="py-item">
          <View className="flex-row items-center gap-item">
            <Text className="flex-1 text-[17px] font-semibold leading-[22px] text-foreground">{item.name || groupFarmerId(item.id)}</Text>
            <Text className="text-[15px] font-semibold text-foreground">{role(item.role)}</Text>
          </View>
          <Text className={small} style={{ fontVariant: ["tabular-nums"] }}>{[groupFarmerId(item.id), formatWhen(item.registeredAt, language, false)].filter(Boolean).join(" · ")}</Text>
          <Text className={small}>{t("aInvitedBy").replace("{name}", item.inviterName || (item.inviterId ? groupFarmerId(item.inviterId) : t("aNotRecordedShort")))}</Text>
          <Text className={small}>{t("aSupervisedBy").replace("{name}", item.ambassadorName || (item.ambassadorId ? groupFarmerId(item.ambassadorId) : t("aNobody")))}</Text>
        </View>
      )}
    />
  );
}
