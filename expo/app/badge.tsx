import { Image } from "expo-image";
import { Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { AccountNeeded } from "@/components/field/AccountNeeded";
import { QrCode } from "@/components/field/QrCode";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { loadBadge, pictureAsText, type BadgeView } from "@/lib/field/account";
import { badgeHtml, badgeLink, badgeStatus } from "@/lib/field/badge";
import { useHelper } from "@/lib/field/helperSession";
import { canPrint, canShare, printPage, sharePage } from "@/lib/field/printing";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });
const main = "min-h-[56px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4";
const quiet = "min-h-[56px] flex-row items-center justify-center gap-stack rounded-control bg-secondary px-4";
const day = (at: number) => new Date(at).toLocaleDateString("en-GB");

/**
 * The badge BST issued to the signed-in Facilitator or Ambassador: shown as it is printed, with the code anyone can
 * scan to check it, and sent to a printer at its real size. It is fetched each time and never kept on the phone.
 */
export default function BadgeScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const helper = useHelper();
  const [view, setView] = useState<BadgeView | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<"print" | "share" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setProblem(null);
    const res = await loadBadge();
    setLoading(false);
    if ("problem" in res) return setProblem(res.problem === "offline" ? "hOffline" : "badgeLoadFailed");
    setView(res);
  }, []);
  useEffect(() => {
    if (helper.status === "in") load();
    else setView(null);
  }, [helper.status, load]);

  const badge = view?.badge ?? null;
  const status = badge ? badgeStatus(badge, Date.now()) : null;

  const out = async (how: "print" | "share") => {
    if (!badge || busy) return;
    setBusy(how);
    // The photo travels inside the page, so the printer needs no internet of its own.
    const photo = view?.photoUrl ? await pictureAsText(view.photoUrl) : null;
    const html = badgeHtml({ badge, photo, validUntil: day(badge.expiresAt) });
    const result = how === "print" ? await printPage(html) : await sharePage(html, badge.serial);
    setBusy(null);
    if (result !== "ok") toast.show({ message: t(result === "missing" ? "badgePrintMissing" : "badgePrintFailed") });
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("homeBadge") }} />
      <MenuAction />
      {helper.status === "starting" ? null : helper.status === "out" ? (
        <AccountNeeded />
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}>
          {!view && !problem ? (
            // The shape of the badge, while it is fetched.
            <View className="items-center">
              <View className="h-[420px] w-full max-w-[320px] rounded-card bg-muted" />
              <View className="mt-group h-[56px] w-full rounded-control bg-muted" />
            </View>
          ) : null}

          {problem ? (
            <>
              <Text className="text-[17px] leading-[24px] text-foreground">{t(problem)}</Text>
              <Pressable accessibilityRole="button" disabled={loading} onPress={load} className={`mt-inset ${main} active:opacity-80`}>
                <Text className="text-[17px] font-bold text-primary-foreground">{t("termsRetry")}</Text>
              </Pressable>
            </>
          ) : null}

          {view && !badge && !problem ? <Text className="text-[17px] leading-[24px] text-foreground">{t("badgeNone")}</Text> : null}

          {badge && status ? (
            <>
              {status === "valid" ? null : (
                <View className="mb-inset flex-row items-center gap-stack rounded-control bg-destructive/10 px-inset py-item">
                  <SymbolView {...symbolProps("exclamationmark.triangle.fill")} size={22} tintColor={c.destructive} />
                  <Text className="flex-1 text-[15px] font-semibold leading-[21px] text-destructive">
                    {status === "revoked" ? t("badgeRevoked") : t("badgeExpired").replace("{d}", day(badge.expiresAt))}
                  </Text>
                </View>
              )}
              {/* A printed thing: dark on white in both appearances, like the paper it becomes. */}
              <View testID="badge-card" className="w-full max-w-[320px] self-center overflow-hidden rounded-card border-hairline border-border bg-white dark:bg-white">
                <View className="bg-[#0d1e13] px-inset py-item dark:bg-[#0d1e13]">
                  <Text className="text-center text-[13px] font-bold tracking-[2px] text-white dark:text-white">BAMBOO SYNERGY TECHNOLOGIES</Text>
                </View>
                <View className="items-center px-inset py-inset">
                  {view?.photoUrl ? (
                    <Image source={{ uri: view.photoUrl }} contentFit="cover" style={{ width: 144, height: 180, borderRadius: 8 }} accessibilityLabel={badge.name} />
                  ) : (
                    <View className="h-[180px] w-[144px] items-center justify-center rounded-control bg-[#e6eaec] dark:bg-[#e6eaec]">
                      <SymbolView {...symbolProps("person.fill")} size={64} tintColor="#8a9499" />
                    </View>
                  )}
                  <Text className="mt-item text-center text-[22px] font-bold leading-[28px] text-[#182125] dark:text-[#182125]">{badge.name}</Text>
                  <Text className="mt-inline text-[15px] font-bold uppercase tracking-[1px] text-[#1f7a3f] dark:text-[#1f7a3f]">{badge.role}</Text>
                  <Text className="mt-inline text-center text-[15px] leading-[21px] text-[#182125] dark:text-[#182125]">{[...badge.areas, badge.country].filter(Boolean).join(" · ")}</Text>
                  <View className="mt-inset">
                    <QrCode value={badgeLink(badge.id)} size={132} label={t("badgeCheck")} />
                  </View>
                  <Text className="mt-item text-center text-[13px] font-bold text-[#b3261e] dark:text-[#b3261e]">{t("badgeWarn")}</Text>
                  <Text selectable className="mt-inline text-[13px] text-[#182125] dark:text-[#182125]" style={{ fontFamily: mono }}>{badge.serial}</Text>
                </View>
              </View>
              <Text className="mt-inset text-center text-[15px] leading-[21px] text-muted-foreground">{t("badgeCheck")}</Text>
              {status === "valid" ? <Text className="mt-inline text-center text-[15px] font-semibold text-foreground">{t("badgeValid").replace("{d}", day(badge.expiresAt))}</Text> : null}
              {badge.ambassadorName ? <Text className="mt-inline text-center text-[15px] text-muted-foreground">{t("teamAmbassador")}: {badge.ambassadorName}</Text> : null}

              <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy != null || !canPrint }} disabled={busy != null} onPress={() => out("print")} className={busy || !canPrint ? `mt-group ${main} opacity-40` : `mt-group ${main} active:opacity-80`}>
                <SymbolView {...symbolProps("printer")} size={22} tintColor={c.primaryForeground} />
                <Text className="text-[17px] font-bold text-primary-foreground">{t(busy === "print" ? "badgePreparing" : "badgePrint")}</Text>
              </Pressable>
              {canShare ? (
                <Pressable accessibilityRole="button" disabled={busy != null} onPress={() => out("share")} className={busy ? `mt-item ${quiet} opacity-40` : `mt-item ${quiet} active:opacity-70`}>
                  <SymbolView {...symbolProps("square.and.arrow.up")} size={22} tintColor={c.foreground} />
                  <Text className="text-[17px] font-semibold text-foreground">{t(busy === "share" ? "badgePreparing" : "badgeShare")}</Text>
                </Pressable>
              ) : null}
              <Text className="mt-item text-[15px] leading-[21px] text-muted-foreground">{t(canPrint ? "badgePrintHint" : "badgePrintMissing")}</Text>
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
