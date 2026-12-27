import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { helperNow, helperSignIn } from "@/lib/field/helperSession";
import { makePortrait } from "@/lib/field/photo";
import { groupFarmerId } from "@/lib/field/rules";
import { confirmStillMe, enterAsHelper, updateSettings, useField } from "@/lib/field/store";
import { runSync, useSync } from "@/lib/field/sync";
import { canSubmitTeam, emptyTeamDetails, inviteUsable, teamBody, teamProblems, type HelperTerms, type TeamDetails, type TeamInvite } from "@/lib/field/team";
import { loadHelperTerms, openTeamInvite, sendTeamRegistration } from "@/lib/field/teamApi";
import { success, tick } from "@/lib/haptics";
import { languages, useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });
const main = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";
const label = "mb-inline mt-inset text-[15px] font-semibold text-foreground";
const wrongText = "mt-inline text-[15px] leading-[21px] text-destructive";
const PHOTO = { width: 512, height: 640, maxBytes: 1_500_000 };
const SITE = "https://www.bamboosynergytec.com";

type Step = "invite" | "details" | "photo" | "terms" | "done";
const refusals: Record<string, Key> = {
  gone: "teamGone", emailLocked: "teamEmailLocked", emailTaken: "teamEmailTaken", phone: "teamPhoneWrong", failed: "regServerError", offline: "regOffline",
};

interface Props {
  open: boolean;
  /** BST's invitation, from an opened link, a pasted link or a scanned QR code. */
  token: string | null;
  onClose: () => void;
  /** The newly registered person wants to see their badge. */
  onBadge: () => void;
}

/**
 * Joining BST's community team with BST's own invitation: invitation, details, photo, BST's terms, done.
 * The terms shown here are Bamboo Synergy Technologies' own, for Facilitators and Ambassadors; farmers get other
 * terms, from another operator, with their invite code. It works only with internet, and nothing the person types
 * or photographs is written to the phone.
 */
export function TeamRegister({ open, token, onClose, onBadge }: Props) {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { settings } = useField();
  const { online } = useSync();
  const offline = online === false;
  const locale = settings.language === "en" ? "en" : "fil";

  const [step, setStep] = useState<Step>("invite");
  const [invite, setInvite] = useState<TeamInvite | null>(null);
  const [terms, setTerms] = useState<HelperTerms | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadProblem, setLoadProblem] = useState<Key | null>(null);
  const [details, setDetails] = useState<TeamDetails>(emptyTeamDetails);
  const [tried, setTried] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<Key | null>(null);
  const [consent, setConsent] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  const [done, setDone] = useState<{ role: TeamInvite["role"]; id: string | null; name: string } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  const load = async () => {
    if (!token) return;
    setLoading(true);
    setLoadProblem(null);
    const res = await openTeamInvite(token);
    setLoading(false);
    if ("problem" in res) {
      if (res.problem === "offline") runSync();
      return setLoadProblem(res.problem === "offline" ? "regOffline" : res.problem === "gone" ? "teamGone" : "teamLoadFailed");
    }
    setInvite(res.invite);
    setTerms(res.terms);
    // The invitation opens in the language BST chose for it, until someone picks one on this phone.
    if (!settings.languageChosen && settings.language !== res.invite.language) updateSettings({ language: res.invite.language });
  };

  useEffect(() => {
    // Opened or closed: nothing typed or photographed is left from before.
    setStep("invite");
    setInvite(null);
    setTerms(null);
    setDetails(emptyTeamDetails);
    setTried(false);
    setPhoto(null);
    setPhotoProblem(null);
    setConsent(false);
    setAccepted(false);
    setSending(false);
    setProblem(null);
    setDone(null);
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, token]);

  useEffect(() => {
    // While the phone has no connection, keep looking for one, so the form can be sent as soon as it is back.
    if (!open || online === true) return;
    const timer = setInterval(() => runSync(), 5000);
    return () => clearInterval(timer);
  }, [open, online]);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  const wrong = teamProblems(details);
  const ready = canSubmitTeam({ online: !offline, photo, details, consent, accepted, terms });
  const set = (key: keyof TeamDetails) => (value: string) => setDetails((d) => ({ ...d, [key]: value }));
  const fieldWrong = (key: keyof TeamDetails) => tried && wrong.includes(key);

  const take = async (from: "camera" | "library") => {
    if (photoBusy) return;
    setPhotoBusy(true);
    setPhotoProblem(null);
    const res = await makePortrait(from, PHOTO);
    setPhotoBusy(false);
    if ("photo" in res) return setPhoto(res.photo);
    if (res.problem === "cancelled") return;
    setPhotoProblem(res.problem === "denied" ? "cameraDenied" : res.problem === "missing" ? "regPhotoMissing" : "regPhotoFailed");
  };

  const submit = async () => {
    if (!token || !invite || !terms || !photo || !ready || sending) return;
    setSending(true);
    setProblem(null);
    const res = await sendTeamRegistration(teamBody({ token, details, photo, terms, locale }));
    if (res === "ok") {
      const { email, password, fullName } = details;
      // Sent: what the person typed and their photo leave the phone's memory at once.
      setDetails(emptyTeamDetails);
      setPhoto(null);
      // The new account is used straight away, so the person need not type it all again.
      const signed = await helperSignIn(email, password);
      const me = signed === "ok" ? helperNow().dashboard : null;
      if (me) await enterAsHelper({ id: me.id, name: me.name, role: me.role }, false).catch(() => {});
      setSending(false);
      setDone({ role: invite.role, id: me?.id ?? null, name: me?.name || fullName.trim() });
      setStep("done");
      success();
      return;
    }
    if (res === "termsOutdated") {
      // BST changed its terms while the form was open: the new text is shown and both boxes are empty again.
      const again = await loadHelperTerms();
      setSending(false);
      setConsent(false);
      setAccepted(false);
      if (again) setTerms(again);
      return setProblem(again ? "regTermsChanged" : "regServerError");
    }
    setSending(false);
    if (res === "offline") runSync();
    if (res === "photo") {
      setPhoto(null);
      setStep("photo");
      return setPhotoProblem("regPhotoRefused");
    }
    if (res === "emailLocked" || res === "emailTaken" || res === "phone") setStep("details");
    setProblem(refusals[res]);
  };

  const leave = () => {
    onClose();
    // Someone who registered and was signed in goes straight on.
    if (step === "done" && done?.id) confirmStillMe().then(() => runSync());
  };
  const back = () => {
    if (step === "invite" || step === "done") return leave();
    setStep(step === "details" ? "invite" : step === "photo" ? "details" : "photo");
  };
  const open_ = (path: string) => Linking.openURL(`${SITE}${path}`).catch(() => toast.show({ message: t("linkFailed") }));
  const padding = { paddingTop: Platform.OS === "ios" ? 16 : insets.top + 8, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, flexGrow: 1 };

  const box = (on: boolean, flip: () => void, text: string) => (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => {
        tick();
        flip();
      }}
      className="min-h-[56px] flex-row gap-item py-item active:opacity-70"
    >
      <View className={on ? "h-[28px] w-[28px] items-center justify-center rounded-[6px] bg-primary" : "h-[28px] w-[28px] rounded-[6px] border-2 border-muted-foreground"}>
        {on ? <SymbolView {...symbolProps("checkmark")} size={20} tintColor={c.primaryForeground} /> : null}
      </View>
      <Text className="flex-1 text-[17px] leading-[24px] text-foreground">{text}</Text>
    </Pressable>
  );
  const fact = (name: string, value: string) => (
    <View className="min-h-[52px] justify-center py-stack">
      <Text className="text-[15px] font-semibold text-muted-foreground">{name}</Text>
      <Text className="mt-inline text-[17px] leading-[22px] text-foreground">{value}</Text>
    </View>
  );

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={leave}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView ref={scroll} testID="team-register" className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={padding}>
          <View className="mb-item flex-row items-center gap-stack">
            {step === "done" ? (
              <View className="min-h-[44px] flex-1" />
            ) : (
              <View className="flex-1 flex-row">
                <Pressable accessibilityRole="button" accessibilityLabel={t(step === "invite" ? "regLeave" : "back")} onPress={back} className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary">
                  <SymbolView {...symbolProps(step === "invite" ? "xmark" : "chevron.left")} size={22} tintColor={c.foreground} />
                </Pressable>
              </View>
            )}
            {languages.map((l) => {
              const on = settings.language === l.code;
              return (
                <Pressable
                  key={l.code}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    tick();
                    updateSettings({ language: l.code, languageChosen: true });
                  }}
                  className={on ? "min-h-[44px] items-center justify-center rounded-control bg-secondary px-inset" : "min-h-[44px] items-center justify-center rounded-control px-inset active:bg-secondary"}
                >
                  <Text className={on ? "text-[15px] font-bold text-foreground" : "text-[15px] font-semibold text-muted-foreground"}>{l.name}</Text>
                </Pressable>
              );
            })}
          </View>

          {step === "invite" && !invite ? (
            loading || !loadProblem ? (
              // The shape of what is coming, while the invitation is checked.
              <View accessibilityLabel={t("teamChecking")}>
                <View className="h-[34px] w-3/4 rounded-control bg-muted" />
                <View className="mt-item h-[72px] rounded-control bg-muted" />
                <View className="mt-group h-[52px] w-1/2 rounded-control bg-muted" />
                <View className="mt-item h-[52px] w-2/3 rounded-control bg-muted" />
              </View>
            ) : (
              <>
                <Text className="text-[22px] font-bold leading-[28px] text-foreground">{t(loadProblem)}</Text>
                <View className="min-h-[32px] flex-1" />
                {loadProblem === "teamGone" ? null : (
                  <Pressable accessibilityRole="button" onPress={load} className={`${main} active:opacity-80`}>
                    <Text className="text-[17px] font-bold text-primary-foreground">{t("termsRetry")}</Text>
                  </Pressable>
                )}
                <Pressable accessibilityRole="button" onPress={leave} className={`mt-item ${quiet}`}>
                  <Text className="text-[17px] font-semibold text-foreground">{t("close")}</Text>
                </Pressable>
              </>
            )
          ) : null}

          {step === "invite" && invite ? (
            <>
              <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("teamTitle").replace("{role}", t(invite.role))}</Text>
              <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("teamBody")}</Text>
              <View className="mt-group">
                {fact(t("teamArea"), [...invite.areas, invite.countryName].filter(Boolean).join(" · "))}
                {invite.role === "facilitator" && invite.ambassadorName ? fact(t("teamAmbassador"), invite.ambassadorName) : null}
                {invite.teamName ? fact(t("teamTeam"), invite.teamName) : null}
              </View>
              {inviteUsable(invite) ? null : <Text className="mt-inset text-[15px] font-semibold leading-[21px] text-destructive">{t("teamNoArea")}</Text>}
              <View className="min-h-[32px] flex-1" />
              {inviteUsable(invite) ? (
                <Pressable accessibilityRole="button" onPress={() => setStep("details")} className={`${main} active:opacity-80`}>
                  <Text className="text-[17px] font-bold text-primary-foreground">{t("regContinue")}</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {step === "details" && invite ? (
            <>
              <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regDetailsTitle")}</Text>
              {problem ? <Text className="mt-stack text-[15px] font-semibold leading-[21px] text-destructive">{t(problem)}</Text> : null}
              <Text className={label}>{t("regFullName")}</Text>
              <Input value={details.fullName} onChangeText={set("fullName")} accessibilityLabel={t("regFullName")} autoCapitalize="words" autoCorrect={false} autoComplete="name" maxLength={120} className="min-h-[56px] text-[17px]" />
              {fieldWrong("fullName") ? <Text className={wrongText}>{t("regNameWrong")}</Text> : null}
              <Text className={label}>{t("teamEmail")}</Text>
              <Input value={details.email} onChangeText={set("email")} accessibilityLabel={t("teamEmail")} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" maxLength={254} className="min-h-[56px] text-[17px]" />
              {fieldWrong("email") ? <Text className={wrongText}>{t("regEmailWrong")}</Text> : invite.emailLocked ? <Text className="mt-inline text-[15px] leading-[21px] text-muted-foreground">{t("teamEmailLocked")}</Text> : null}
              <Text className={label}>{t("teamPhone")}</Text>
              <Input value={details.phone} onChangeText={set("phone")} accessibilityLabel={t("teamPhone")} placeholder="09XXXXXXXXX" keyboardType="phone-pad" autoComplete="tel" maxLength={24} className="min-h-[56px] text-[17px]" />
              {fieldWrong("phone") ? <Text className={wrongText}>{t("teamPhoneWrong")}</Text> : null}
              <Text className={label}>{t("teamPassword")}</Text>
              <Input value={details.password} onChangeText={set("password")} accessibilityLabel={t("teamPassword")} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword" maxLength={128} className="min-h-[56px] text-[17px]" />
              <Text className={fieldWrong("password") ? wrongText : "mt-inline text-[15px] leading-[21px] text-muted-foreground"}>{t(fieldWrong("password") ? "teamPasswordWrong" : "teamPasswordHint")}</Text>
              <View className="min-h-[32px] flex-1" />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setTried(true);
                  setProblem(null);
                  if (!wrong.length) setStep("photo");
                }}
                className={`${main} active:opacity-80`}
              >
                <Text className="text-[17px] font-bold text-primary-foreground">{t("regContinue")}</Text>
              </Pressable>
            </>
          ) : null}

          {step === "photo" ? (
            <>
              <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regPhotoTitle")}</Text>
              <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("regPhotoBody")}</Text>
              <View className="mt-inset items-center">
                {photo ? (
                  <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} contentFit="cover" style={{ width: 200, height: 250, borderRadius: 12 }} accessibilityLabel={t("regPhotoLabel")} />
                ) : (
                  <View className="h-[250px] w-[200px] items-center justify-center rounded-control bg-muted">
                    {photoBusy ? <ActivityIndicator color={c.foreground} /> : <SymbolView {...symbolProps("person.fill")} size={72} tintColor={c.mutedForeground} />}
                  </View>
                )}
              </View>
              <Text className="mt-item min-h-[21px] text-center text-[15px] leading-[21px] text-destructive">{photoBusy ? "" : photoProblem ? t(photoProblem) : ""}</Text>
              <Pressable accessibilityRole="button" disabled={photoBusy} onPress={() => take("camera")} className={photo ? `mt-item flex-row gap-stack ${quiet}` : `mt-item flex-row gap-stack ${main} active:opacity-80`}>
                <SymbolView {...symbolProps("camera")} size={22} tintColor={photo ? c.foreground : c.primaryForeground} />
                <Text className={photo ? "text-[17px] font-semibold text-foreground" : "text-[17px] font-bold text-primary-foreground"}>{t(photoBusy ? "regPreparing" : photo ? "regRetake" : "regTakePhoto")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={photoBusy} onPress={() => take("library")} className={`mt-item flex-row gap-stack ${quiet}`}>
                <SymbolView {...symbolProps("photo.on.rectangle")} size={22} tintColor={c.foreground} />
                <Text className="text-[17px] font-semibold text-foreground">{t("regChoosePhoto")}</Text>
              </Pressable>
              <View className="min-h-[32px] flex-1" />
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: !photo }} disabled={!photo} onPress={() => setStep("terms")} className={photo ? `${main} active:opacity-80` : `${main} opacity-40`}>
                <Text className="text-[17px] font-bold text-primary-foreground">{t("regContinue")}</Text>
              </Pressable>
            </>
          ) : null}

          {step === "terms" && terms ? (
            <>
              <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("teamTermsTitle")}</Text>
              <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">
                {t("regOperator").replace("{name}", "Bamboo Synergy Technologies (BST)")} · {t("termsNewVersion").replace("{v}", terms.version)}
              </Text>
              <View className="mt-inset rounded-card bg-card p-inset">
                <Text selectable className="text-[17px] leading-[24px] text-foreground">{terms.text[locale]}</Text>
              </View>
              <Text className="mb-stack mt-group text-[15px] leading-[21px] text-muted-foreground">{t("regTickHint")}</Text>
              {box(accepted, () => setAccepted((v) => !v), t("teamAck"))}
              {box(consent, () => setConsent((v) => !v), t("teamConsent"))}
              <View className="mt-stack flex-row flex-wrap gap-stack">
                <Pressable accessibilityRole="link" onPress={() => open_("/privacy")} className="min-h-[44px] justify-center rounded-control bg-secondary px-inset active:opacity-70">
                  <Text className="text-[15px] font-semibold text-foreground">{t("teamReadPrivacy")}</Text>
                </Pressable>
                <Pressable accessibilityRole="link" onPress={() => open_("/terms")} className="min-h-[44px] justify-center rounded-control bg-secondary px-inset active:opacity-70">
                  <Text className="text-[15px] font-semibold text-foreground">{t("teamReadTerms")}</Text>
                </Pressable>
              </View>
              {offline ? (
                <View className="mt-inset flex-row items-center gap-stack rounded-control bg-destructive/10 px-inset py-item">
                  <SymbolView {...symbolProps("exclamationmark.triangle.fill")} size={22} tintColor={c.destructive} />
                  <Text className="flex-1 text-[15px] font-semibold leading-[21px] text-destructive">{t("regOffline")}</Text>
                </View>
              ) : null}
              {problem ? <Text className="mt-inset text-[15px] font-semibold leading-[21px] text-destructive">{t(problem)}</Text> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !ready || sending }}
                disabled={!ready || sending}
                onPress={submit}
                className={ready && !sending ? `mt-inset ${main} active:opacity-80` : `mt-inset ${main} opacity-40`}
              >
                <Text className="text-center text-[17px] font-bold text-primary-foreground">{t(sending ? "regSubmitting" : "regSubmit")}</Text>
              </Pressable>
            </>
          ) : null}

          {step === "done" && done ? (
            <>
              <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("teamDoneTitle").replace("{role}", t(done.role))}</Text>
              {done.name ? <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{done.name}</Text> : null}
              {done.id ? (
                <>
                  <Text className="mt-group text-[15px] font-semibold text-muted-foreground">{t("regYourId")}</Text>
                  <Text selectable adjustsFontSizeToFit numberOfLines={1} className="mt-inline text-[48px] font-bold leading-[58px] text-foreground" style={{ fontFamily: mono }}>
                    {groupFarmerId(done.id)}
                  </Text>
                </>
              ) : null}
              <Text className="mt-inset text-[17px] leading-[24px] text-foreground">{t(done.id ? "teamDoneBody" : "teamDoneNoSignIn")}</Text>
              <View className="min-h-[32px] flex-1" />
              {done.id ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    leave();
                    onBadge();
                  }}
                  className={`flex-row gap-stack ${main} active:opacity-80`}
                >
                  <SymbolView {...symbolProps("person.text.rectangle", { android: "badge" })} size={22} tintColor={c.primaryForeground} />
                  <Text className="text-[17px] font-bold text-primary-foreground">{t("teamOpenBadge")}</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" onPress={leave} className={done.id ? `mt-item ${quiet}` : `${main} active:opacity-80`}>
                <Text className={done.id ? "text-[17px] font-semibold text-foreground" : "text-[17px] font-bold text-primary-foreground"}>{t(done.id ? "regContinue" : "close")}</Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
