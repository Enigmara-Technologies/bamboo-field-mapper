import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { loadTerms, sendAgreement } from "@/lib/field/appCheck";
import { helperPass, onePass, useHelper } from "@/lib/field/helperSession";
import { agreeNeedsAccount, canAgree, type TermsDoc } from "@/lib/field/release";
import { newId } from "@/lib/field/rules";
import { activeFarmer, signOut, useField } from "@/lib/field/store";
import { success, tick } from "@/lib/haptics";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const main = "min-h-[60px] items-center justify-center rounded-control bg-primary px-4";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";

/**
 * Over every screen while the back office says the signed-in person has not agreed to the current terms: they read
 * them, tick the boxes themselves and agree, or sign out. Nothing recorded on the phone is touched, and nothing new
 * can be recorded under their name until they have agreed. It needs internet: the terms come from the back office.
 * The back office picks the terms by who the person is: a farmer reads the registration terms of the operator that
 * registers farmers, a Facilitator or Ambassador reads BST's own terms for them. A farmer agrees with their ID;
 * everyone else has a BST account and shows it is theirs with its email and password, which are not kept.
 */
export function TermsGate() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const field = useField();
  const me = activeFarmer(field);
  const due = field.ready && field.entered && me?.termsDue ? me.termsDue : null;
  const farmerId = me?.id ?? "";
  const locale = field.settings.language;
  const [doc, setDoc] = useState<TermsDoc | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const [loading, setLoading] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  // One number for one agreement: a second try after a lost answer is not counted twice.
  const requestId = useRef(newId());
  const helper = useHelper();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Someone already signed in to their BST account on this phone is not asked for it again.
  const askAccount = agreeNeedsAccount(me?.role) && helper.status !== "in";

  const load = useCallback(async () => {
    if (!farmerId) return;
    setLoading(true);
    setProblem(null);
    const res = await loadTerms(farmerId);
    setLoading(false);
    if ("doc" in res) {
      setDoc(res.doc);
      setTicked([]);
      requestId.current = newId();
    } else if ("problem" in res) {
      setDoc(null);
      setProblem(res.problem === "offline" ? "termsOffline" : "termsFailed");
    }
  }, [farmerId]);

  useEffect(() => {
    setDoc(null);
    setTicked([]);
    setEmail("");
    setPassword("");
    if (due) load();
  }, [due, load]);

  const agree = async () => {
    if (!doc || !canAgree(doc, ticked)) return;
    setSending(true);
    setProblem(null);
    let pass: string | undefined;
    if (agreeNeedsAccount(me?.role)) {
      const got = askAccount ? await onePass(email, password) : await helperPass();
      const token = typeof got === "string" ? got : got.token;
      if (token === "wrong" || token === "offline" || token === "failed" || token === "ended") {
        setSending(false);
        return setProblem(token === "wrong" ? "hWrong" : token === "offline" ? "termsOffline" : "termsAccountHint");
      }
      pass = token;
    }
    const res = await sendAgreement({ farmerId, doc, ticked, locale, requestId: requestId.current, pass });
    setSending(false);
    setPassword("");
    if (res === "ok") {
      success();
      toast.show({ message: t("termsThanks") });
    } else if (res === "outdated") {
      await load();
      setProblem("termsChangedAgain");
    } else {
      setProblem(res === "offline" ? "termsOffline" : res === "account" ? "termsAccountHint" : "termsNotSent");
    }
  };
  const ready = doc != null && canAgree(doc, ticked) && (!askAccount || (email.trim().length > 3 && password.length > 0));

  return (
    <Modal visible={due != null} animationType="none" onRequestClose={() => {}}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View testID="terms-gate" className="flex-1 bg-background">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }}>
        <SymbolView {...symbolProps("doc.text")} size={40} tintColor={c.primary} />
        <Text className="mt-item text-[28px] font-bold leading-[34px] text-foreground">{t("termsNewTitle")}</Text>
        <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("termsNewBody")}</Text>

        {loading && !doc ? (
          <View className="mt-group gap-item">
            <View className="h-[20px] w-2/3 rounded-control bg-muted" />
            <View className="h-[220px] rounded-card bg-muted" />
            <View className="h-[56px] rounded-control bg-muted" />
          </View>
        ) : null}

        {doc ? (
          <>
            <Text className="mt-group text-[15px] font-semibold text-muted-foreground">
              {[t("termsNewVersion").replace("{v}", doc.version), doc.operator ? t("regOperator").replace("{name}", doc.operator) : ""].filter(Boolean).join(" · ")}
            </Text>
            <View className="mt-stack rounded-card bg-card p-inset">
              <Text selectable className="text-[17px] leading-[24px] text-foreground">{doc.terms[locale] ?? doc.terms.en}</Text>
            </View>
            <Text className="mb-stack mt-group text-[15px] leading-[21px] text-muted-foreground">{t("regTickHint")}</Text>
            {doc.decisions.map((d) => {
              const on = ticked.includes(d.id);
              return (
                <Pressable
                  key={d.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    tick();
                    setTicked((list) => (on ? list.filter((id) => id !== d.id) : [...list, d.id]));
                  }}
                  className="min-h-[56px] flex-row gap-item py-item active:opacity-70"
                >
                  <View className={on ? "h-[28px] w-[28px] items-center justify-center rounded-[6px] bg-primary" : "h-[28px] w-[28px] rounded-[6px] border-2 border-muted-foreground"}>
                    {on ? <SymbolView {...symbolProps("checkmark")} size={20} tintColor={c.primaryForeground} /> : null}
                  </View>
                  <Text className="flex-1 text-[17px] leading-[24px] text-foreground">
                    {d[locale] ?? d.en}{d.required ? "" : ` (${t("optional")})`}
                  </Text>
                </Pressable>
              );
            })}
            {askAccount ? (
              <View className="mt-inset">
                <Text className="text-[15px] leading-[21px] text-muted-foreground">{t("termsAccountHint")}</Text>
                <Text className="mb-inline mt-item text-[15px] font-semibold text-foreground">{t("hEmail")}</Text>
                <Input value={email} onChangeText={setEmail} accessibilityLabel={t("hEmail")} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" className="min-h-[56px] text-[17px]" />
                <Text className="mb-inline mt-item text-[15px] font-semibold text-foreground">{t("hPassword")}</Text>
                <Input value={password} onChangeText={setPassword} accessibilityLabel={t("hPassword")} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" textContentType="password" className="min-h-[56px] text-[17px]" />
              </View>
            ) : null}
          </>
        ) : null}

        {problem ? <Text className="mt-inset text-[15px] font-semibold leading-[21px] text-destructive">{t(problem)}</Text> : null}

        <View className="mt-group gap-item">
          {doc ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !ready || sending }}
              disabled={!ready || sending}
              onPress={agree}
              className={ready && !sending ? `${main} active:opacity-80` : `${main} opacity-40`}
            >
              <Text className="text-[17px] font-bold text-primary-foreground">{t(sending ? "termsSending" : "termsAgree")}</Text>
            </Pressable>
          ) : loading ? null : (
            <Pressable accessibilityRole="button" onPress={load} className={`${main} active:opacity-80`}>
              <Text className="text-[17px] font-bold text-primary-foreground">{t("termsRetry")}</Text>
            </Pressable>
          )}
          {/* On a shared phone the next person must still be able to sign in. */}
          <Pressable accessibilityRole="button" onPress={() => signOut()} className={quiet}>
            <Text className="text-[17px] font-semibold text-foreground">{t("termsSignOut")}</Text>
          </Pressable>
        </View>
      </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
