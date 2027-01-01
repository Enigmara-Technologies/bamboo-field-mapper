import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { helperNow, helperSignIn, helperSignOut } from "@/lib/field/helperSession";
import { enterAsHelper } from "@/lib/field/store";
import { runSync } from "@/lib/field/sync";
import { success } from "@/lib/haptics";
import { useT, type Key } from "@/lib/i18n";

const main = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";
const label = "mb-inline mt-inset text-[15px] font-semibold text-foreground";
const problems: Record<string, Key> = { wrong: "hWrong", offline: "hOffline", not_helper: "hNotHelper", failed: "hFailed" };

/**
 * A Facilitator or Ambassador enters the app with the email and password of their BST account. The back office
 * says who they are, so they need not know their BST ID. Farmers have no such account and use their ID.
 */
export function TeamSignIn({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  const filled = email.trim().length > 3 && password.length > 0;

  useEffect(() => {
    if (open) return;
    // Closed: nothing typed stays behind.
    setEmail("");
    setPassword("");
    setProblem(null);
  }, [open]);

  const go = async () => {
    if (!filled || busy) return;
    setBusy(true);
    setProblem(null);
    const result = await helperSignIn(email, password);
    const me = helperNow().dashboard;
    if (result === "ok" && me) {
      setPassword("");
      success();
      await enterAsHelper({ id: me.id, name: me.name, role: me.role }).catch(() => setProblem("notSaved"));
      // Ask the back office at once about this person's terms and the newest app.
      runSync();
      setBusy(false);
      return;
    }
    setBusy(false);
    if (result === "ok") {
      // A BST admin who is no Facilitator or Ambassador: the phone does not know their BST ID from this sign-in.
      await helperSignOut();
      return setProblem("aUseIdFirst");
    }
    setProblem(problems[result]);
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, flexGrow: 1 }}>
          <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("hSignInTitle")}</Text>
          <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("hSignInBody")}</Text>
          <Text className={label}>{t("hEmail")}</Text>
          <Input value={email} onChangeText={setEmail} accessibilityLabel={t("hEmail")} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" className="min-h-[56px] text-[17px]" />
          <Text className={label}>{t("hPassword")}</Text>
          <Input value={password} onChangeText={setPassword} accessibilityLabel={t("hPassword")} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" textContentType="password" onSubmitEditing={go} className="min-h-[56px] text-[17px]" />
          {problem ? <Text className="mt-inline text-[15px] leading-[21px] text-destructive">{t(problem)}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !filled || busy }} disabled={!filled || busy} onPress={go} className={filled && !busy ? `mt-inset ${main} active:opacity-80` : `mt-inset ${main} opacity-40`}>
            <Text className="text-[17px] font-bold text-primary-foreground">{t(busy ? "hSigningIn" : "hSignIn")}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} className={`mt-item ${quiet}`}>
            <Text className="text-[17px] font-semibold text-foreground">{t("cancel")}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
