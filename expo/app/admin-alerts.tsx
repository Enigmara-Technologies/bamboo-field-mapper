import { Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { Linking, Modal, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminGate, AdminProblemView, AdminSkeleton, AdminStale, Hairline, SectionTitle, useAdminLoad } from "@/components/field/AdminParts";
import { MenuAction } from "@/components/field/MenuAction";
import { SegmentedControl } from "@/components/native/SegmentedControl";
import { Toggle } from "@/components/native/Toggle";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { formatWhen, type Prefs, type PushState } from "@/lib/field/admin";
import { failed, loadPush, savePrefs, testPush } from "@/lib/field/adminApi";
import { disableOnThisPhone, enableOnThisPhone, phoneRegistered, pushAvailability, refreshToken, type EnableResult } from "@/lib/field/adminPush";
import { useField } from "@/lib/field/store";
import { success } from "@/lib/haptics";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const main = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";
const enableProblem: Record<Exclude<EnableResult, "ok">, Key> = {
  denied: "aPushDenied", blocked: "aPushBlocked", no_service: "aPushNoService", offline: "aOffline", failed: "aPushFailed", ended: "aEnded", not_admin: "aNotAdmin",
};
const testText: Record<string, Key> = {
  sent: "aTestSent", not_configured: "aNotConfigured", no_device: "aNoPhone", none: "aTestNone", offline: "aOffline", ended: "aEnded", not_admin: "aNotAdmin", invalid: "aFailed", unknown: "aFailed", failed: "aFailed",
};

/** An admin's own phone alerts: off until they switch them on here. Nobody else is ever asked. */
export default function AdminAlertsScreen() {
  const t = useT();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("aAlerts") }} />
      <MenuAction />
      <AdminGate>
        <Alerts />
      </AdminGate>
    </View>
  );
}

function Alerts() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const language = useField().settings.language === "fil" ? "fil" : "en";
  const available = pushAvailability();
  const { data, setData, problem, loading, refreshing, onRefresh, reload } = useAdminLoad(loadPush, "push");
  // Whether this very phone is on the signed-in admin's list.
  const [here, setHere] = useState(false);
  const [primer, setPrimer] = useState(false);
  const [busy, setBusy] = useState<"enable" | "stop" | "test" | null>(null);
  const [trouble, setTrouble] = useState<Exclude<EnableResult, "ok"> | null>(null);

  const look = useCallback(async () => setHere(await phoneRegistered()), []);
  useEffect(() => {
    void look();
    // Android may have replaced this phone's token since the last visit.
    void refreshToken().then(look);
  }, [look]);

  if (!data) return loading ? <AdminSkeleton /> : <AdminProblemView problem={problem ?? "failed"} onRetry={reload} />;

  const change = async (next: Partial<Prefs>) => {
    const before = data;
    // Shown at once; put back if the back office does not confirm it.
    setData({ ...data, ...next });
    const saved = await savePrefs(before, next);
    if (saved == null) return;
    if (failed(saved)) {
      setData(before);
      toast.show({ message: t(saved.problem === "offline" ? "aOffline" : "aPrefsFailed") });
    } else setData(saved);
  };

  const enable = async () => {
    setBusy("enable");
    setTrouble(null);
    const result = await enableOnThisPhone();
    setBusy(null);
    await look();
    if (result === "ok") {
      success();
      toast.show({ message: t("aPushOn") });
      await reload();
    } else setTrouble(result);
  };
  const stop = async () => {
    setBusy("stop");
    const result = await disableOnThisPhone();
    setBusy(null);
    await look();
    if (result === "ok") {
      toast.show({ message: t("aPushStopped") });
      await reload();
    } else toast.show({ message: t(result === "offline" ? "aStopOffline" : "aFailed") });
  };
  const test = async () => {
    setBusy("test");
    const result = await testPush();
    setBusy(null);
    if (result === "sent") success();
    toast.show({ message: t(testText[result]) });
  };
  const onEnabled = (on: boolean) => {
    // Alerts are switched on only once a phone is registered for them.
    if (on && !here && available === "ready") return setPrimer(true);
    if (on && !data.devices.length) return void toast.show({ message: t("aNoPhone") });
    void change({ enabled: on });
  };

  const notice = (text: string, testID?: string) => (
    <View testID={testID} className="flex-row gap-stack rounded-card bg-secondary p-inset">
      <SymbolView {...symbolProps("info.circle", { android: "info" })} size={22} tintColor={c.foreground} />
      <Text className="flex-1 text-[15px] leading-[21px] text-foreground">{text}</Text>
    </View>
  );
  const row = (key: keyof Pick<PushState, "registrations" | "plots" | "clumps" | "fraud">, label: Key, detail?: Key) => (
    <View className="py-inline">
      <Toggle label={t(label)} detail={detail ? t(detail) : undefined} value={data[key]} onChange={(v) => void change({ [key]: v })} />
    </View>
  );

  return (
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        <AdminStale problem={problem} />
        {data.configured ? null : notice(t("aNotConfigured"), "alerts-not-configured")}

        <SectionTitle>{t("aThisPhone")}</SectionTitle>
        {available === "web" || available === "android_only" ? (
          notice(t("aAndroidOnly"), "alerts-android-only")
        ) : available === "missing" ? (
          notice(t("aPushNoService"))
        ) : here ? (
          <View>
            <View className="flex-row items-center gap-stack">
              <SymbolView {...symbolProps("checkmark.circle.fill")} size={22} tintColor={c.primary} />
              <Text className="flex-1 text-[17px] leading-[22px] text-foreground">{t("aPhoneOn")}</Text>
            </View>
            <Pressable accessibilityRole="button" disabled={busy != null} onPress={test} className={`mt-inset ${main} ${busy ? "opacity-40" : "active:opacity-80"}`}>
              <Text className="text-[17px] font-bold text-primary-foreground">{t(busy === "test" ? "aTesting" : "aTest")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy != null} onPress={stop} className={`mt-item ${quiet}`}>
              <Text className="text-[17px] font-semibold text-foreground">{t(busy === "stop" ? "aStopping" : "aStopHere")}</Text>
            </Pressable>
          </View>
        ) : (
          <View>
            <Text className="text-[17px] leading-[24px] text-foreground">{t("aPhoneOff")}</Text>
            <Pressable testID="alerts-enable" accessibilityRole="button" disabled={busy != null} onPress={() => setPrimer(true)} className={`mt-inset ${main} ${busy ? "opacity-40" : "active:opacity-80"}`}>
              <Text className="text-[17px] font-bold text-primary-foreground">{t(busy === "enable" ? "aEnabling" : "aEnable")}</Text>
            </Pressable>
          </View>
        )}
        {trouble ? (
          <View className="mt-item">
            <Text className="text-[15px] leading-[21px] text-destructive">{t(enableProblem[trouble])}</Text>
            {trouble === "blocked" ? (
              <Pressable accessibilityRole="button" onPress={() => Linking.openSettings().catch(() => {})} className={`mt-item ${quiet}`}>
                <Text className="text-[17px] font-semibold text-foreground">{t("aOpenSettings")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <SectionTitle>{t("aWhat")}</SectionTitle>
        <Toggle label={t("aAlertsSwitch")} detail={t(data.enabled ? "aAlertsSwitchOn" : "aAlertsSwitchOff")} value={data.enabled} onChange={onEnabled} />
        <View className="mt-inset">
          <SegmentedControl
            options={[{ label: t("aInstant"), value: "instant" }, { label: t("aDigest"), value: "digest" }]}
            value={data.mode}
            onChange={(mode) => void change({ mode })}
          />
        </View>
        <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t(data.mode === "digest" ? "aDigestNote" : "aInstantNote")}</Text>

        <SectionTitle>{t("aInstantKinds")}</SectionTitle>
        {row("registrations", "aKindRegistrations")}
        <Hairline />
        {row("plots", "aKindPlots")}
        <Hairline />
        {row("clumps", "aKindClumps")}
        <Hairline />
        {row("fraud", "aKindFraud", "aKindFraudNote")}
        <Text className="mt-stack text-[13px] leading-[18px] text-muted-foreground">{t("aPrivacyNote")}</Text>

        <SectionTitle>{t("aPhones")}</SectionTitle>
        {data.devices.length ? (
          data.devices.map((d, i) => (
            <View key={`${d.platform}-${d.lastSeenAt}-${i}`}>
              {i ? <Hairline /> : null}
              <View className="min-h-[52px] justify-center py-stack">
                <Text className="text-[17px] leading-[22px] text-foreground">{d.platform === "android" ? "Android" : d.platform || t("aPhone")}{d.appVersion ? ` · BST Field ${d.appVersion}` : ""}</Text>
                <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{t("aLastSeen").replace("{t}", formatWhen(d.lastSeenAt, language))}</Text>
              </View>
            </View>
          ))
        ) : (
          <Text className="text-[15px] leading-[21px] text-muted-foreground">{t("aNoPhones")}</Text>
        )}
      </ScrollView>

      <Modal visible={primer} transparent animationType="fade" onRequestClose={() => setPrimer(false)}>
        <View className="flex-1 items-center justify-center bg-black/60 px-margin">
          <View className="w-full max-w-[420px] rounded-card bg-background p-margin">
            <SymbolView {...symbolProps("bell.fill")} size={40} tintColor={c.primary} />
            <Text className="mt-item text-[22px] font-bold leading-[28px] text-foreground">{t("aPrimerTitle")}</Text>
            <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("aPrimerBody")}</Text>
            <Pressable
              testID="alerts-primer-continue"
              accessibilityRole="button"
              onPress={() => {
                setPrimer(false);
                // After the sheet is gone, so Android's own question never sits on top of it.
                setTimeout(() => void enable(), 500);
              }}
              className={`mt-group ${main} active:opacity-80`}
            >
              <Text className="text-[17px] font-bold text-primary-foreground">{t("gpsContinue")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}
