import { Stack, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { ConfirmDelete } from "@/components/field/ConfirmDelete";
import { FarmerSheet } from "@/components/field/FarmerSheet";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { APP_VERSION } from "@/lib/field/appVersion";
import { waitingPlots } from "@/lib/field/areas";
import { groupFarmerId, sentRecords, waitingToSend } from "@/lib/field/rules";
import { activeFarmer, deleteRecords, updateSettings, useField } from "@/lib/field/store";
import { sendNow, useSync } from "@/lib/field/sync";
import { languages, useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

import { SyncLine } from "./saved";

export default function SettingsScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const router = useRouter();
  const field = useField();
  const { records, areas, settings, taken, minSpacingM, gridUpdatedAt } = field;
  const farmer = activeFarmer(field);
  const [farmerOpen, setFarmerOpen] = useState(false);
  const { phase } = useSync();
  const [clearing, setClearing] = useState(false);
  const sent = sentRecords(records);
  const waiting = waitingToSend(records).length + waitingPlots(areas).length;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <Stack.Screen options={{ title: t("settings") }} />
      <MenuAction />
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        <Text className="mb-item text-[15px] font-semibold text-muted-foreground">{t("language")}</Text>
        <View className="overflow-hidden rounded-card bg-card">
          {languages.map((l, i) => {
            const on = settings.language === l.code;
            return (
              <View key={l.code}>
                {i ? <View className="ml-inset h-hairline bg-border" /> : null}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => updateSettings({ language: l.code, languageChosen: true })}
                  className="min-h-[56px] flex-row items-center justify-between px-inset active:bg-secondary"
                >
                  <Text className={on ? "text-[17px] font-bold text-foreground" : "text-[17px] text-foreground"}>{l.name}</Text>
                  {on ? <SymbolView {...symbolProps("checkmark")} size={22} tintColor={c.primary} /> : null}
                </Pressable>
              </View>
            );
          })}
        </View>

        <Text className="mb-item mt-group text-[15px] font-semibold text-muted-foreground">{t("signedInAs")}</Text>
        <Pressable accessibilityRole="button" onPress={() => setFarmerOpen(true)} className="min-h-[64px] flex-row items-center gap-item rounded-card bg-card px-inset py-stack active:bg-secondary">
          <SymbolView {...symbolProps("person.fill")} size={22} tintColor={c.foreground} />
          <View className="flex-1">
            <Text className="text-[17px] font-semibold text-foreground">{farmer ? farmer.name || groupFarmerId(farmer.id) : t("signIn")}</Text>
            {farmer?.name ? <Text className="text-[13px] text-muted-foreground">{groupFarmerId(farmer.id)}</Text> : null}
          </View>
          <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
        </Pressable>
        <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("handOverRule")}</Text>

        {/* Always here: a helper's role may not have reached this phone yet. Farmers have no account for it. */}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/helper")}
          className="mt-group min-h-[56px] flex-row items-center gap-item rounded-card bg-card px-inset active:bg-secondary"
        >
          <SymbolView {...symbolProps("person.3")} size={22} tintColor={c.foreground} />
          <Text className="flex-1 text-[17px] text-foreground">{t("helperPages")}</Text>
          <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => Linking.openURL("https://www.bamboosynergytec.com/dashboard").catch(() => toast.show({ message: t("linkFailed") }))}
          className="mt-item min-h-[56px] flex-row items-center gap-item rounded-card bg-card px-inset active:bg-secondary"
        >
          <SymbolView {...symbolProps("safari")} size={22} tintColor={c.foreground} />
          <Text className="flex-1 text-[17px] text-foreground">{t("homeDashboard")}</Text>
          <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/offline-map")}
          className="mt-item min-h-[56px] flex-row items-center gap-item rounded-card bg-card px-inset active:bg-secondary"
        >
          <SymbolView {...symbolProps("map")} size={22} tintColor={c.foreground} />
          <Text className="flex-1 text-[17px] text-foreground">{t("offlineMap")}</Text>
          <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
        </Pressable>

        <Text className="mb-item mt-group text-[15px] font-semibold text-muted-foreground">{t("sharedGrid")}</Text>
        <Text className="text-[17px] font-semibold text-foreground">{t("plantingDistance").replace("{m}", String(minSpacingM))}</Text>
        <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">
          {gridUpdatedAt
            ? `${t("sharedGridCount").replace("{n}", String(taken.size))}. ${t("sharedGridUpdated").replace("{t}", new Date(gridUpdatedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}`
            : t("sharedGridNever")}
        </Text>

        <Text className="mb-item mt-group text-[15px] font-semibold text-muted-foreground">{t("sending_section")}</Text>
        <Text className="text-[17px] font-semibold text-foreground">{waiting ? `${waiting} ${t("waiting").toLowerCase()}` : t("allSent")}</Text>
        <SyncLine />
        {waiting ? (
          <Pressable accessibilityRole="button" disabled={phase === "sending"} onPress={sendNow} className="mt-item min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
            <Text className="text-[17px] font-bold text-primary-foreground">{phase === "sending" ? t("sending") : t("sendNow")}</Text>
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => (sent.length ? setClearing(true) : toast.show({ message: t("removeSentNone") }))}
          className="mt-pause min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70"
        >
          <Text className="text-center text-[17px] font-semibold text-destructive">{t("removeSent")}</Text>
        </Pressable>

        <Text className="mt-pause text-center text-[13px] font-bold tracking-[2px] text-muted-foreground">BAMBOO SYNERGY TECHNOLOGY</Text>
        <Text className="mt-inline text-center text-[13px] text-muted-foreground">{t("appVersion").replace("{v}", APP_VERSION)}</Text>
      </ScrollView>
      <FarmerSheet
        open={farmerOpen}
        onClose={() => setFarmerOpen(false)}
        onHelperPages={() => {
          setFarmerOpen(false);
          router.push("/helper");
        }}
      />
      <ConfirmDelete
        open={clearing}
        title={t("removeSentAsk")}
        unsent={false}
        onClose={() => setClearing(false)}
        onDelete={() => deleteRecords(sent.map((r) => r.id))}
      />
    </KeyboardAvoidingView>
  );
}
