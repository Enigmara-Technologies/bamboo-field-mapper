import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminGate, AdminProblemView, AdminSkeleton, ChoiceRow, Hairline, LinkRow, SectionTitle, useAdminPages } from "@/components/field/AdminParts";
import { MenuAction } from "@/components/field/MenuAction";
import { DateField } from "@/components/native/DateField";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { dayOf, daysOk, filterCount, tenureKey, typeKey, type FarmerFilter, type FarmerRow } from "@/lib/field/admin";
import { loadFarmers } from "@/lib/field/adminApi";
import { formatCount, formatHa } from "@/lib/field/areas";
import { MINDORO_TRIBES } from "@/lib/field/invite";
import { groupFarmerId } from "@/lib/field/rules";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** Every farmer BST knows, with search and filters. With `helper`: the farmers of one Facilitator or Ambassador, or of nobody. */
export default function AdminFarmersScreen() {
  const t = useT();
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: t("aAllFarmers") }} />
        <MenuAction />
        <AdminGate>
          <Farmers />
        </AdminGate>
      </View>
    </KeyboardAvoidingView>
  );
}

function Farmers() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ helper?: string; helperName?: string }>();
  const [typed, setTyped] = useState("");
  const [filter, setFilter] = useState<FarmerFilter>(() => ({ helper: params.helper || undefined }));
  const [sheet, setSheet] = useState(false);
  // The list follows the typing after a short pause, so every letter is not a request of its own.
  useEffect(() => {
    const timer = setTimeout(() => setFilter((f) => (f.search === typed.trim() || (!f.search && !typed.trim()) ? f : { ...f, search: typed.trim() })), 400);
    return () => clearTimeout(timer);
  }, [typed]);
  const { page, busy, problem, refreshing, onRefresh, more, retry } = useAdminPages<FarmerRow>((limit, offset) => loadFarmers(filter, limit, offset), JSON.stringify(filter));
  const set = filterCount(filter);
  const helperLabel = filter.helper === "none" ? t("aNoHelper") : filter.helper ? t("aFarmersOf").replace("{name}", params.helperName || groupFarmerId(filter.helper)) : null;

  return (
    <>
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
            <Input value={typed} onChangeText={(v) => setTyped(v.slice(0, 80))} accessibilityLabel={t("aSearchFarmers")} placeholder={t("aSearchFarmers")} placeholderTextColor={c.mutedForeground} autoCapitalize="none" autoCorrect={false} returnKeyType="search" className="min-h-[52px] text-[17px]" />
            <Pressable testID="farmers-filters" accessibilityRole="button" onPress={() => setSheet(true)} className="mt-stack min-h-[48px] flex-row items-center justify-center gap-stack rounded-control bg-secondary px-4 active:opacity-70">
              <SymbolView {...symbolProps("line.3.horizontal.decrease")} size={20} tintColor={c.foreground} />
              <Text className="text-[17px] font-semibold text-foreground">{set ? t("aFiltersOn").replace("{n}", String(set)) : t("aFilters")}</Text>
            </Pressable>
            {helperLabel ? <Text className="mt-item text-[17px] font-semibold leading-[22px] text-foreground">{helperLabel}</Text> : null}
            {busy === "first" || (problem && !page.rows.length) ? null : (
              <Text testID="farmers-count" className="mt-item text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {t("aFarmerCount").replace("{n}", formatCount(page.total))}
              </Text>
            )}
          </View>
        }
        ListEmptyComponent={
          busy === "first" ? <AdminSkeleton /> : problem ? <AdminProblemView problem={problem} onRetry={retry} /> : <Text className="mt-inset text-[17px] leading-[24px] text-foreground">{t("aNoFarmers")}</Text>
        }
        ListFooterComponent={
          busy === "more" ? (
            <ActivityIndicator style={{ marginTop: 16 }} color={c.mutedForeground} />
          ) : problem && page.rows.length ? (
            <AdminProblemView problem={problem} onRetry={retry} />
          ) : undefined
        }
        renderItem={({ item }) => (
          <LinkRow
            testID={`farmer-${item.id}`}
            title={item.name || groupFarmerId(item.id)}
            sub={[
              [groupFarmerId(item.id), item.tribe ?? t(typeKey(item.farmerType)), item.withdrawn ? t("hWithdrawn") : null].filter(Boolean).join(" · "),
              t("aFarmerLine").replace("{p}", formatCount(item.plots)).replace("{h}", formatHa(item.areaM2)).replace("{c}", formatCount(item.clumps.registered)),
              item.helperName ? t("aHelperIs").replace("{name}", item.helperName) : t("aNoHelperShort"),
            ].join("\n")}
            onPress={() => router.push({ pathname: "/admin-farmer", params: { id: item.id } })}
          />
        )}
      />
      <Filters open={sheet} filter={filter} helperName={params.helperName} fixedHelper={params.helper} onClose={() => setSheet(false)} onApply={(next) => setFilter({ ...next, search: filter.search })} />
    </>
  );
}

function Filters({ open, filter, helperName, fixedHelper, onClose, onApply }: {
  open: boolean; filter: FarmerFilter; helperName?: string; fixedHelper?: string; onClose: () => void; onApply: (f: FarmerFilter) => void;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [f, setF] = useState<FarmerFilter>(filter);
  const [dates, setDates] = useState<{ from: Date; to: Date } | null>(null);
  useEffect(() => {
    if (!open) return;
    setF(filter);
    setDates(null);
  }, [open, filter]);
  const days = dates ? { from: dayOf(dates.from), to: dayOf(dates.to) } : { from: f.from, to: f.to };
  const good = daysOk(days);
  const button = "min-h-[56px] items-center justify-center rounded-control px-4";

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView className="flex-1 bg-background" contentContainerStyle={{ paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
        <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("aFilters")}</Text>

        <SectionTitle>{t("aFilterHelper")}</SectionTitle>
        <ChoiceRow label={t("aAll")} chosen={!f.helper} onPress={() => setF({ ...f, helper: undefined })} />
        <ChoiceRow label={t("aNoHelper")} chosen={f.helper === "none"} onPress={() => setF({ ...f, helper: "none" })} />
        {fixedHelper && fixedHelper !== "none" ? (
          <ChoiceRow label={helperName || groupFarmerId(fixedHelper)} chosen={f.helper === fixedHelper} onPress={() => setF({ ...f, helper: fixedHelper })} />
        ) : null}

        <SectionTitle>{t("aFilterType")}</SectionTitle>
        <ChoiceRow label={t("aAll")} chosen={!f.farmerType} onPress={() => setF({ ...f, farmerType: undefined })} />
        <ChoiceRow label={t("regWhoTribe")} chosen={f.farmerType === "tribe_member"} onPress={() => setF({ ...f, farmerType: "tribe_member" })} />
        <ChoiceRow label={t("regWhoIndividual")} chosen={f.farmerType === "individual"} onPress={() => setF({ ...f, farmerType: "individual", tribe: undefined, landTenure: undefined })} />

        {f.farmerType === "individual" ? null : (
          <>
            <SectionTitle>{t("regTribe")}</SectionTitle>
            <ChoiceRow label={t("aAll")} chosen={!f.tribe} onPress={() => setF({ ...f, tribe: undefined })} />
            {MINDORO_TRIBES.map((tribe) => (
              <ChoiceRow key={tribe} label={tribe} chosen={f.tribe === tribe} onPress={() => setF({ ...f, tribe })} />
            ))}
            <SectionTitle>{t("aFilterLand")}</SectionTitle>
            <ChoiceRow label={t("aAll")} chosen={!f.landTenure} onPress={() => setF({ ...f, landTenure: undefined })} />
            <ChoiceRow label={t(tenureKey("titled"))} chosen={f.landTenure === "titled"} onPress={() => setF({ ...f, landTenure: "titled" })} />
            <ChoiceRow label={t(tenureKey("ancestral_domain"))} chosen={f.landTenure === "ancestral_domain"} onPress={() => setF({ ...f, landTenure: "ancestral_domain" })} />
          </>
        )}

        <SectionTitle>{t("aFilterDates")}</SectionTitle>
        <ChoiceRow
          label={t("aAnyTime")}
          chosen={!dates && !f.from && !f.to}
          onPress={() => {
            setDates(null);
            setF({ ...f, from: undefined, to: undefined });
          }}
        />
        <ChoiceRow label={t("aChooseDays")} chosen={dates != null || !!f.from || !!f.to} onPress={() => setDates(dates ?? { from: new Date(), to: new Date() })} />
        {dates ? (
          <>
            <DateField label={t("aFrom")} value={dates.from} onChange={(from) => setDates({ ...dates, from })} />
            <DateField label={t("aTo")} value={dates.to} onChange={(to) => setDates({ ...dates, to })} />
          </>
        ) : f.from || f.to ? (
          <Text className="text-[15px] leading-[21px] text-muted-foreground">{[f.from, f.to].filter(Boolean).join(" – ")}</Text>
        ) : null}
        {good ? null : <Text className="text-[15px] leading-[21px] text-destructive">{t("aDaysWrong")}</Text>}
        <Text className="mt-stack text-[13px] leading-[18px] text-muted-foreground">{t("aDaysNote")}</Text>

        <Pressable
          testID="filters-apply"
          accessibilityRole="button"
          accessibilityState={{ disabled: !good }}
          disabled={!good}
          onPress={() => {
            onApply({ ...f, ...days });
            onClose();
          }}
          className={good ? `mt-group ${button} bg-primary active:opacity-80` : `mt-group ${button} bg-primary opacity-40`}
        >
          <Text className="text-[17px] font-bold text-primary-foreground">{t("aShow")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            onApply({});
            onClose();
          }}
          className={`mt-item ${button} bg-secondary active:opacity-70`}
        >
          <Text className="text-[17px] font-semibold text-foreground">{t("aClearFilters")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onClose} className={`mt-item ${button} active:opacity-70`}>
          <Text className="text-[17px] font-semibold text-foreground">{t("cancel")}</Text>
        </Pressable>
      </ScrollView>
    </Modal>
  );
}
