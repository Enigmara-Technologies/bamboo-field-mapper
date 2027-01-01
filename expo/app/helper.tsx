import { Stack, useRouter } from "expo-router";
import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import { useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { QrCode } from "@/components/field/QrCode";
import { Register } from "@/components/field/Register";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { formatCount } from "@/lib/field/areas";
import { CODE_DAYS, dashboardEstimate, eventCodes, newCodeBody, personalCode, type InviteCode } from "@/lib/field/helper";
import { closeCode, createCode, helperSignIn, helperSignOut, loadDashboard, useHelper } from "@/lib/field/helperSession";
import { groupInvite, inviteLink } from "@/lib/field/invite";
import { formatMoney, groupFarmerId } from "@/lib/field/rules";
import { activeFarmer, useField } from "@/lib/field/store";
import { useHelperFresh } from "@/lib/field/useHelperFresh";
import { success, tick } from "@/lib/haptics";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });
const main = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";
const label = "mb-inline mt-inset text-[15px] font-semibold text-foreground";
const wrongText = "mt-inline text-[15px] leading-[21px] text-destructive";
const signInProblem: Record<string, Key> = { wrong: "hWrong", offline: "hOffline", not_helper: "hNotHelper", failed: "hFailed" };

/**
 * The pages of a Facilitator or Ambassador: their invite codes, registering people, and the way to their people and
 * incentives. They open only after signing in with the helper's BST account; farmers have no such account.
 */
export default function HelperScreen() {
  const t = useT();
  // Opening the page asks for fresh figures, and they keep refreshing while it is shown.
  const helper = useHelperFresh();

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <Stack.Screen options={{ title: t("helperPages") }} />
      <MenuAction />
      {helper.status === "starting" ? <View className="flex-1 bg-background" /> : helper.status === "out" ? <SignInForm /> : <Codes />}
    </KeyboardAvoidingView>
  );
}

function SignInForm() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const me = activeFarmer(useField());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  const filled = email.trim().length > 3 && password.length > 0;

  const go = async () => {
    if (!filled || busy) return;
    setBusy(true);
    setProblem(null);
    const result = await helperSignIn(email, password);
    setBusy(false);
    if (result === "ok") return success();
    setProblem(signInProblem[result]);
  };

  return (
    <ScrollView className="flex-1 bg-background" contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}>
      <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("hSignInTitle")}</Text>
      <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("hSignInBody")}</Text>
      <Text className={label}>{t("hEmail")}</Text>
      <Input value={email} onChangeText={setEmail} accessibilityLabel={t("hEmail")} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" className="min-h-[56px] text-[17px]" />
      <Text className={label}>{t("hPassword")}</Text>
      <Input value={password} onChangeText={setPassword} accessibilityLabel={t("hPassword")} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" textContentType="password" onSubmitEditing={go} className="min-h-[56px] text-[17px]" />
      {problem ? <Text className={wrongText}>{t(problem)}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !filled || busy }} disabled={!filled || busy} onPress={go} className={filled && !busy ? `mt-inset ${main} active:opacity-80` : `mt-inset ${main} opacity-40`}>
        <Text className="text-[17px] font-bold text-primary-foreground">{t(busy ? "hSigningIn" : "hSignIn")}</Text>
      </Pressable>
      {me?.role === "facilitator" || me?.role === "ambassador" ? (
        <Pressable accessibilityRole="button" onPress={() => router.push("/network")} className="mt-group min-h-[56px] flex-row items-center gap-item rounded-card bg-card px-inset active:bg-secondary">
          <Text className="flex-1 text-[17px] text-foreground">{t("hPublic")}</Text>
          <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

function Codes() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { dashboard: d, loading, problem, notHelper } = useHelper();
  const [pulling, setPulling] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const padding = { paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 };
  const signOutButton = (
    <Pressable accessibilityRole="button" onPress={() => helperSignOut()} className={`mt-pause ${quiet}`}>
      <Text className="text-[17px] font-semibold text-foreground">{t("hSignOut")}</Text>
    </Pressable>
  );

  if (!d) {
    return (
      <ScrollView className="flex-1 bg-background" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={padding}>
        {notHelper ? (
          // A BST admin who is no Facilitator or Ambassador: there are no codes, only the admin pages.
          <>
            <Text className="text-[17px] leading-[24px] text-foreground">{t("aSignedInAdmin")}</Text>
            <Pressable testID="to-admin" accessibilityRole="button" onPress={() => router.replace("/admin")} className={`mt-inset ${main} active:opacity-80`}>
              <Text className="text-[17px] font-bold text-primary-foreground">{t("aTitle")}</Text>
            </Pressable>
          </>
        ) : loading || !problem ? (
          // The shape of what is coming, while the first answer is on its way.
          <View>
            <View className="h-[20px] w-[160px] rounded-control bg-muted" />
            <View className="mt-item h-[56px] w-[220px] rounded-control bg-muted" />
            <View className="mt-inset h-[220px] w-[220px] rounded-control bg-muted" />
            <View className="mt-inset h-[56px] rounded-control bg-muted" />
          </View>
        ) : (
          <>
            <Text className="text-[17px] leading-[24px] text-foreground">{t(problem === "offline" ? "hOffline" : "hLoadFailed")}</Text>
            <Pressable accessibilityRole="button" onPress={() => loadDashboard()} className={`mt-inset ${main} active:opacity-80`}>
              <Text className="text-[17px] font-bold text-primary-foreground">{t("netRetry")}</Text>
            </Pressable>
          </>
        )}
        {signOutButton}
      </ScrollView>
    );
  }

  const personal = personalCode(d.codes);
  const events = eventCodes(d.codes);
  const shown: InviteCode | null = d.codes.find((x) => x.code === picked && x.active) ?? personal ?? events.find((x) => x.active) ?? null;
  const canRegister = d.eligible && shown != null;

  const share = async (code: string) => {
    try {
      await Share.share({ message: t("hShareText").replace("{code}", groupInvite(code)).replace("{link}", inviteLink(code)) });
    } catch {
      toast.show({ message: t("hShareFailed") });
    }
  };
  const close = async (code: string) => {
    setBusy(true);
    const result = await closeCode(code);
    setBusy(false);
    setClosing(null);
    if (result !== "ok") toast.show({ message: t(result === "offline" ? "hOffline" : "hCloseFailed") });
  };

  const est = dashboardEstimate(d);
  const links: { key: Key; icon: SFSymbol; android?: AndroidSymbol; to: "/helper-people" | "/helper-incentives" | "/helper-facilitators" | "/badge" | "/vault"; value?: string }[] = [
    { key: "hMyPeople", icon: "person.2", to: "/helper-people", value: formatCount(d.direct.people) },
    { key: "hMyIncentives", icon: "banknote", to: "/helper-incentives", value: est ? formatMoney(est.monthly, d.currency) : undefined },
    ...(d.facilitators ? [{ key: "hMyFacilitators" as Key, icon: "person.3" as SFSymbol, to: "/helper-facilitators" as const, value: formatCount(d.facilitators.length) }] : []),
    { key: "homeBadge", icon: "person.text.rectangle", android: "badge", to: "/badge" },
    { key: "homeVault", icon: "folder", to: "/vault" },
  ];

  const header = (
    <View>
      <Text className="text-[15px] font-semibold text-muted-foreground">{t(d.role)} · {groupFarmerId(d.id)}</Text>
      <Text className="mt-inline text-[22px] font-bold leading-[28px] text-foreground">{d.name}</Text>
      {problem ? <Text className="mt-stack text-[15px] leading-[21px] text-destructive">{t(problem === "offline" ? "hOffline" : "hLoadFailed")}</Text> : null}
      {d.eligible ? null : (
        <View className="mt-inset flex-row items-center gap-stack rounded-control bg-destructive/10 px-inset py-item">
          <SymbolView {...symbolProps("exclamationmark.triangle.fill")} size={22} tintColor={c.destructive} />
          <Text className="flex-1 text-[15px] font-semibold leading-[21px] text-destructive">{t("hNotEligible")}</Text>
        </View>
      )}

      {shown ? (
        <View className="mt-group items-center">
          <Text className="text-[15px] font-semibold text-muted-foreground">{shown.kind === "personal" ? t("hYourCode") : [shown.label, shown.place].filter(Boolean).join(", ")}</Text>
          <Text selectable className="mt-inline text-[44px] font-bold leading-[54px] text-foreground" style={{ fontFamily: mono }}>{groupInvite(shown.code)}</Text>
          <View className="mt-item">
            <QrCode value={inviteLink(shown.code)} size={220} label={t("hQr").replace("{code}", groupInvite(shown.code))} />
          </View>
        </View>
      ) : (
        <Text className="mt-group text-[17px] leading-[24px] text-foreground">{t("hNoCode")}</Text>
      )}

      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canRegister }} disabled={!canRegister} onPress={() => setRegistering(true)} className={canRegister ? `mt-inset flex-row gap-stack ${main} active:opacity-80` : `mt-inset flex-row gap-stack ${main} opacity-40`}>
        <SymbolView {...symbolProps("person.badge.plus")} size={22} tintColor={c.primaryForeground} />
        <Text className="text-[17px] font-bold text-primary-foreground">{t("hRegister")}</Text>
      </Pressable>
      {shown ? (
        <Pressable accessibilityRole="button" onPress={() => share(shown.code)} className={`mt-item flex-row gap-stack ${quiet}`}>
          <SymbolView {...symbolProps("square.and.arrow.up")} size={22} tintColor={c.foreground} />
          <Text className="text-[17px] font-semibold text-foreground">{t("hShare")}</Text>
        </Pressable>
      ) : null}

      <View className="mt-group overflow-hidden rounded-card bg-card">
        {links.map((l, i) => (
          <View key={l.key}>
            {i ? <View className="ml-inset h-hairline bg-border" /> : null}
            <Pressable accessibilityRole="button" onPress={() => router.push(l.to)} className="min-h-[56px] flex-row items-center gap-item px-inset active:bg-secondary">
              <SymbolView {...symbolProps(l.icon, l.android ? { android: l.android } : {})} size={22} tintColor={c.foreground} />
              <Text className="flex-1 text-[17px] text-foreground">{t(l.key)}</Text>
              {l.value ? <Text className="text-[17px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{l.value}</Text> : null}
              <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
            </Pressable>
          </View>
        ))}
      </View>

      <Text className="mb-stack mt-group text-[15px] font-semibold text-muted-foreground">{t("hEventCodes")}</Text>
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={events}
        keyExtractor={(x) => x.code}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshing={pulling}
        onRefresh={async () => {
          setPulling(true);
          await loadDashboard();
          setPulling(false);
        }}
        contentContainerStyle={padding}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
        ListEmptyComponent={<Text className="text-[15px] leading-[21px] text-muted-foreground">{t("hNoEventCodes")}</Text>}
        renderItem={({ item }) => {
          const on = shown?.code === item.code;
          return (
            <View className="py-item">
              <View className="flex-row items-center gap-item">
                <View className="flex-1">
                  <Text className="text-[17px] font-semibold text-foreground">{item.label ?? groupInvite(item.code)}</Text>
                  <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                    {[
                      groupInvite(item.code),
                      item.place,
                      item.maxUses ? t("hUsesMax").replace("{n}", formatCount(item.uses)).replace("{m}", formatCount(item.maxUses)) : t("hUses").replace("{n}", formatCount(item.uses)),
                      item.expiresAt ? t("hEnds").replace("{d}", new Date(item.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })) : null,
                    ].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                {item.active ? null : <Text className="text-[15px] font-semibold text-muted-foreground">{t("hClosed")}</Text>}
              </View>
              {item.active && closing !== item.code ? (
                <View className="mt-stack flex-row gap-stack">
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { tick(); setPicked(on ? null : item.code); }} className={on ? "min-h-[44px] flex-1 items-center justify-center rounded-control bg-primary/10 px-inset" : "min-h-[44px] flex-1 items-center justify-center rounded-control bg-secondary px-inset active:opacity-70"}>
                    <Text className={on ? "text-[15px] font-bold text-primary" : "text-[15px] font-semibold text-foreground"}>{t(on ? "hShowing" : "hShow")}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => share(item.code)} className="min-h-[44px] flex-1 items-center justify-center rounded-control bg-secondary px-inset active:opacity-70">
                    <Text className="text-[15px] font-semibold text-foreground">{t("hShare")}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setClosing(item.code)} className="min-h-[44px] flex-1 items-center justify-center rounded-control bg-secondary px-inset active:opacity-70">
                    <Text className="text-[15px] font-semibold text-destructive">{t("hCloseCode")}</Text>
                  </Pressable>
                </View>
              ) : null}
              {closing === item.code ? (
                // Closing cannot be undone, so it is asked once more, here on the row.
                <View className="mt-stack">
                  <Text className="text-[15px] leading-[21px] text-foreground">{t("hCloseAsk")}</Text>
                  <View className="mt-stack flex-row gap-stack">
                    <Pressable accessibilityRole="button" disabled={busy} onPress={() => setClosing(null)} className="min-h-[44px] flex-1 items-center justify-center rounded-control bg-secondary px-inset active:opacity-70">
                      <Text className="text-[15px] font-semibold text-foreground">{t("hCloseKeep")}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" disabled={busy} onPress={() => close(item.code)} className="min-h-[44px] flex-1 items-center justify-center rounded-control bg-destructive/10 px-inset active:opacity-70">
                      <Text className="text-[15px] font-bold text-destructive">{t("hCloseYes")}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          );
        }}
        ListFooterComponent={
          <View>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !d.eligible }} disabled={!d.eligible} onPress={() => setCreating(true)} className={d.eligible ? `mt-inset flex-row gap-stack ${quiet}` : `mt-inset flex-row gap-stack ${quiet} opacity-40`}>
              <SymbolView {...symbolProps("plus")} size={22} tintColor={c.foreground} />
              <Text className="text-[17px] font-semibold text-foreground">{t("hCreateCode")}</Text>
            </Pressable>
            {signOutButton}
          </View>
        }
      />
      <NewCode open={creating} onClose={() => setCreating(false)} onMade={(code) => setPicked(code)} />
      <Register
        open={registering}
        assisted
        initialCode={shown?.code}
        onClose={() => {
          setRegistering(false);
          // The people just registered show in the counts.
          loadDashboard();
        }}
      />
    </View>
  );
}

function NewCode({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (code: string) => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const [days, setDays] = useState<number | null>(null);
  const [maxUses, setMaxUses] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<"label" | "maxUses" | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setPlace("");
    setDays(null);
    setMaxUses("");
    setWrong(null);
    setProblem(null);
  }, [open]);

  const make = async () => {
    if (busy) return;
    const made = newCodeBody({ label: name, place, days, maxUses }, new Date());
    setWrong("problem" in made ? made.problem ?? null : null);
    if (!("body" in made) || !made.body) return;
    setBusy(true);
    setProblem(null);
    const result = await createCode(made.body);
    setBusy(false);
    if ("code" in result) {
      success();
      onMade(result.code);
      return onClose();
    }
    setProblem(result.problem === "too_many_codes" ? "hTooMany" : result.problem === "not_allowed" ? "hNotEligible" : result.problem === "offline" ? "hOffline" : "hCodeFailed");
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, flexGrow: 1 }}>
          <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("hNewCodeTitle")}</Text>
          <Text className={label}>{t("hLabel")}</Text>
          <Input value={name} onChangeText={setName} placeholder={t("hLabelPlaceholder")} accessibilityLabel={t("hLabel")} maxLength={80} className="min-h-[56px] text-[17px]" />
          {wrong === "label" ? <Text className={wrongText}>{t("hLabelWrong")}</Text> : null}
          <Text className={label}>{t("hPlace")}</Text>
          <Input value={place} onChangeText={setPlace} accessibilityLabel={t("hPlace")} autoCapitalize="words" maxLength={80} className="min-h-[56px] text-[17px]" />
          <Text className={label}>{t("hValidFor")}</Text>
          <View className="flex-row flex-wrap gap-stack">
            {CODE_DAYS.map((n) => {
              const on = days === n;
              return (
                <Pressable key={String(n)} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => { tick(); setDays(n); }} className={on ? "min-h-[44px] items-center justify-center rounded-control bg-primary px-inset" : "min-h-[44px] items-center justify-center rounded-control bg-secondary px-inset active:opacity-70"}>
                  <Text className={on ? "text-[15px] font-bold text-primary-foreground" : "text-[15px] font-semibold text-foreground"}>
                    {n == null ? t("hNoEnd") : n === 1 ? t("hToday") : t("hDays").replace("{n}", String(n))}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text className={label}>{t("hMaxUses")}</Text>
          <Input value={maxUses} onChangeText={setMaxUses} accessibilityLabel={t("hMaxUses")} keyboardType="number-pad" maxLength={6} className="min-h-[56px] text-[17px]" />
          {wrong === "maxUses" ? <Text className={wrongText}>{t("hMaxWrong")}</Text> : null}
          {problem ? <Text className="mt-inset text-[15px] font-semibold leading-[21px] text-destructive">{t(problem)}</Text> : null}
          <View className="min-h-[32px] flex-1" />
          <Pressable accessibilityRole="button" disabled={busy} onPress={make} className={busy ? `${main} opacity-40` : `${main} active:opacity-80`}>
            <Text className="text-[17px] font-bold text-primary-foreground">{t(busy ? "hCreating" : "hCreate")}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} className={`mt-item ${quiet}`}>
            <Text className="text-[17px] font-semibold text-foreground">{t("cancel")}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
