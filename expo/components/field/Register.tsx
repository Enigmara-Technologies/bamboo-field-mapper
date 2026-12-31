import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { QrScanner } from "@/components/field/QrScanner";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import {
  canSubmit, detailsProblems, emptyDetails, groupInvite, INVITE_LENGTH, MINDORO_TRIBES, normaliseInvite, registerBody, shownDecisions, validInvite,
  type Details, type Invite, type Registered,
} from "@/lib/field/invite";
import { makePortrait } from "@/lib/field/photo";
import { checkInvite, sendRegistration } from "@/lib/field/register";
import { groupFarmerId, newId } from "@/lib/field/rules";
import { confirmStillMe, forgetRegistered, keepRegistered, updateSettings, useField } from "@/lib/field/store";
import { runSync, useSync } from "@/lib/field/sync";
import { teamTokenFromScan } from "@/lib/field/team";
import { success, tick } from "@/lib/haptics";
import { languages, useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });
const main = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";
const label = "mb-inline mt-inset text-[15px] font-semibold text-foreground";
const wrongText = "mt-inline text-[15px] leading-[21px] text-destructive";

const refusalText: Record<string, Key> = {
  code_unknown: "regCodeUnknown", code_closed: "regCodeClosed", code_expired: "regCodeExpired", code_full: "regCodeFull",
  helper_inactive: "regHelperInactive", server_error: "regCodeError", offline: "regOffline",
};
const fieldText: Record<string, Key> = { fullName: "regFullName", phone: "regPhone", email: "regEmail", tribe: "regTribe", ancestralDomain: "regTribe" };

type Step = "code" | "scan" | "who" | "tribe" | "land" | "details" | "photo" | "terms" | "done";
/** Where "back" leads from each step. From the details it depends on whether the person is a tribe member. */
const before: Partial<Record<Step, Step>> = { scan: "code", who: "code", tribe: "who", land: "tribe", photo: "details", terms: "photo" };

interface Props {
  open: boolean;
  onClose: () => void;
  /** A code from an opened link or from the helper's own pages; it is checked at once. */
  initialCode?: string;
  /** A helper registers other people on their own phone: nobody registered here becomes the phone's farmer. */
  assisted?: boolean;
  /** The person pasted or scanned BST's own invitation for a Facilitator or Ambassador: that sign-up is another one. */
  onTeam?: (token: string) => void;
}

/**
 * Joining with an invite code: code, tribe member or individual farmer (a tribe member also names their tribe and
 * their land), details, photo, terms, done. It works only with internet, and nothing the person answers, types or
 * photographs is written to the phone: it lives on these screens until it is sent, then it is gone.
 */
export function Register({ open, onClose, initialCode, assisted, onTeam }: Props) {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { settings } = useField();
  const { online } = useSync();
  const offline = online === false;

  const [step, setStep] = useState<Step>("code");
  const [codeText, setCodeText] = useState("");
  const [invite, setInvite] = useState<Invite | null>(null);
  const [checking, setChecking] = useState(false);
  const [codeProblem, setCodeProblem] = useState<Key | null>(null);
  const [details, setDetails] = useState<Details>(emptyDetails);
  const [tried, setTried] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<Key | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<Registered | null>(null);
  // One number per person: sending the same form again can never make a second person.
  const requestId = useRef(newId());
  const scroll = useRef<ScrollViewInstance>(null);

  const check = async (raw: string) => {
    const code = normaliseInvite(raw);
    if (!validInvite(code) || checking) return;
    setChecking(true);
    setCodeProblem(null);
    const res = await checkInvite(code);
    setChecking(false);
    if ("invite" in res) return setInvite(res.invite);
    if (res.refused === "offline") runSync();
    setCodeProblem(refusalText[res.refused]);
  };

  /** Everything about the last person leaves the screen and memory; only the invite code may stay. */
  const fresh = (code: string) => {
    requestId.current = newId();
    setStep("code");
    setCodeText(code ? groupInvite(code) : "");
    setInvite(null);
    setCodeProblem(null);
    setDetails(emptyDetails);
    setTried(false);
    setPhoto(null);
    setPhotoProblem(null);
    setTicked([]);
    setSending(false);
    setProblem(null);
    setDone(null);
    if (code) check(code);
  };

  useEffect(() => {
    if (!open) {
      // Closed: nothing typed or photographed stays behind.
      setDetails(emptyDetails);
      setPhoto(null);
      setTicked([]);
      setDone(null);
      return;
    }
    // The registration screens open in Filipino until someone has picked a language on this phone.
    if (!settings.languageChosen && settings.language !== "fil") updateSettings({ language: "fil" });
    fresh(normaliseInvite(initialCode ?? ""));
    runSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    // While the phone has no connection, keep looking for one, so the form can be sent as soon as it is back.
    if (!open || online === true) return;
    const timer = setInterval(() => runSync(), 5000);
    return () => clearInterval(timer);
  }, [open, online]);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step, invite]);

  const wrong = detailsProblems(details);
  const shown = invite ? shownDecisions(invite.decisions, details) : [];
  const ready = invite != null && canSubmit({ online: !offline, photo, invite, ticked, details });
  const locale = settings.language === "en" ? "en" : "fil";

  const take = async (from: "camera" | "library") => {
    if (!invite || photoBusy) return;
    setPhotoBusy(true);
    setPhotoProblem(null);
    const res = await makePortrait(from, invite.photo);
    setPhotoBusy(false);
    if ("photo" in res) return setPhoto(res.photo);
    if (res.problem === "cancelled") return;
    setPhotoProblem(res.problem === "denied" ? "cameraDenied" : res.problem === "missing" ? "regPhotoMissing" : "regPhotoFailed");
  };

  const submit = async () => {
    if (!invite || !photo || !ready || sending) return;
    setSending(true);
    setProblem(null);
    const res = await sendRegistration(registerBody({ requestId: requestId.current, invite, details, locale, ticked, photo, at: new Date() }));
    if ("registered" in res) {
      // Sent: the person's details and photo leave the phone's memory at once. Only the ID and the name go on.
      setDetails(emptyDetails);
      setPhoto(null);
      setTicked([]);
      if (!assisted) await keepRegistered(res.registered).catch(() => {});
      setSending(false);
      setDone(res.registered);
      setStep("done");
      success();
      return;
    }
    const refused = res.refused;
    if (refused.reason === "terms_outdated") {
      // The terms changed while the form was open: the new text is shown and every box is empty again.
      const again = await checkInvite(invite.code);
      setSending(false);
      setTicked([]);
      if ("invite" in again) {
        setInvite(again.invite);
        setProblem(t("regTermsChanged"));
      } else {
        setProblem(t(refusalText[again.refused]));
      }
      return;
    }
    setSending(false);
    if (refused.reason === "offline") {
      runSync();
      return setProblem(t("regOffline"));
    }
    if (refused.reason === "invalid") return setProblem(fieldText[refused.field] ? t("regInvalid").replace("{field}", t(fieldText[refused.field])) : t("regServerError"));
    if (refused.reason === "consent_required") return setProblem(t("regConsentRefused"));
    if (refused.reason === "photo_required" || refused.reason === "photo_invalid" || refused.reason === "photo_too_large") {
      setPhoto(null);
      setStep("photo");
      return setPhotoProblem("regPhotoRefused");
    }
    setProblem(refused.reason === "server_error" ? t("regServerError") : t(refusalText[refused.reason]));
  };

  const back = () => {
    if (step === "code" && invite) return setInvite(null);
    if (step === "code" || step === "done") return leave();
    setStep(step === "details" ? (details.kind === "tribe" ? "land" : "who") : (before[step] ?? "code"));
  };
  const leave = () => {
    onClose();
    // Someone who registered on their own phone goes straight on to the main menu.
    if (step === "done" && done && !assisted) confirmStillMe();
  };

  const set = (key: "fullName" | "phone" | "email") => (value: string) => setDetails((d) => ({ ...d, [key]: value }));
  const fieldWrong = (key: keyof Details) => tried && wrong.includes(key);
  /** One answer to tap: the tap is the answer, and the next question follows at once. */
  const choice = (key: string, on: boolean, title: string, sub: string | null, pick: () => void) => (
    <Pressable
      key={key}
      testID={`reg-${key}`}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={() => {
        tick();
        pick();
      }}
      className={on ? "min-h-[64px] flex-row items-center gap-item rounded-card bg-primary px-inset py-item active:opacity-80" : "min-h-[64px] flex-row items-center gap-item rounded-card bg-card px-inset py-item active:bg-secondary"}
    >
      <View className="flex-1">
        <Text className={on ? "text-[20px] font-bold leading-[26px] text-primary-foreground" : "text-[20px] font-bold leading-[26px] text-foreground"}>{title}</Text>
        {sub ? <Text className={on ? "mt-inline text-[15px] leading-[21px] text-primary-foreground" : "mt-inline text-[15px] leading-[21px] text-muted-foreground"}>{sub}</Text> : null}
      </View>
      <SymbolView {...symbolProps(on ? "checkmark" : "chevron.right")} size={on ? 22 : 18} tintColor={on ? c.primaryForeground : c.mutedForeground} />
    </Pressable>
  );
  const typedCode = normaliseInvite(codeText);
  const padding = { paddingTop: Platform.OS === "ios" ? 16 : insets.top + 8, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, flexGrow: 1 };

  const offlineBox = offline ? (
    <View className="mt-inset flex-row items-center gap-stack rounded-control bg-destructive/10 px-inset py-item">
      <SymbolView {...symbolProps("exclamationmark.triangle.fill")} size={22} tintColor={c.destructive} />
      <Text className="flex-1 text-[15px] font-semibold leading-[21px] text-destructive">{t("regOffline")}</Text>
    </View>
  ) : null;

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={leave}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        {step === "scan" ? (
          <QrScanner
            onTeam={onTeam}
            onBack={() => setStep("code")}
            onCode={(code) => {
              setStep("code");
              setCodeText(groupInvite(code));
              check(code);
            }}
          />
        ) : (
          <ScrollView ref={scroll} className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={padding}>
            <View className="mb-item flex-row items-center gap-stack">
              {step === "done" ? (
                <View className="min-h-[44px] flex-1" />
              ) : (
                <View className="flex-1 flex-row">
                  <Pressable accessibilityRole="button" accessibilityLabel={t(step === "code" && !invite ? "regLeave" : "back")} onPress={back} className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary">
                    <SymbolView {...symbolProps(step === "code" && !invite ? "xmark" : "chevron.left")} size={22} tintColor={c.foreground} />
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

            {step === "code" && !invite ? (
              <>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regCodeTitle")}</Text>
                <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("regCodeBody")}</Text>
                {offlineBox}
                <Text className={label}>{t("regCodeLabel")}</Text>
                <Input
                  value={codeText}
                  onChangeText={(v) => {
                    // A pasted invitation link from BST is a different sign-up.
                    const team = onTeam ? teamTokenFromScan(v) : null;
                    if (team) return onTeam?.(team);
                    setCodeText(onTeam ? v : v.slice(0, INVITE_LENGTH + 3));
                    setCodeProblem(null);
                  }}
                  placeholder="ABC-DEF"
                  accessibilityLabel={t("regCodeLabel")}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  autoComplete="off"
                  onSubmitEditing={() => check(codeText)}
                  className="min-h-[64px] text-center text-[28px] font-bold tracking-[4px]"
                  style={{ fontFamily: mono }}
                />
                {codeProblem ? <Text className={wrongText}>{t(codeProblem)}</Text> : typedCode.length >= INVITE_LENGTH && !validInvite(typedCode) ? <Text className={wrongText}>{t("regCodeUnknown")}</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !validInvite(typedCode) || checking }}
                  disabled={!validInvite(typedCode) || checking}
                  onPress={() => check(codeText)}
                  className={validInvite(typedCode) && !checking ? `mt-inset ${main} active:opacity-80` : `mt-inset ${main} opacity-40`}
                >
                  <Text className="text-[17px] font-bold text-primary-foreground">{t(checking ? "regChecking" : "regCheck")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setStep("scan")} className={`mt-item flex-row gap-stack ${quiet}`}>
                  <SymbolView {...symbolProps("qrcode")} size={22} tintColor={c.foreground} />
                  <Text className="text-[17px] font-semibold text-foreground">{t("regScan")}</Text>
                </Pressable>
                {onTeam ? <Text className="mt-inset text-[15px] leading-[21px] text-muted-foreground">{t("regTeamHint")}</Text> : null}
              </>
            ) : null}

            {step === "code" && invite ? (
              <>
                <Text className="text-[15px] font-semibold text-muted-foreground" style={{ fontFamily: mono }}>{groupInvite(invite.code)}</Text>
                <Text className="mt-stack text-[28px] font-bold leading-[34px] text-foreground">
                  {t("regInvitedBy").replace("{name}", invite.facilitator.name || groupFarmerId(invite.facilitator.id)).replace("{role}", t(invite.facilitator.role))}
                </Text>
                {invite.event || invite.facilitator.place ? (
                  <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">
                    {invite.event ? [invite.event.label, invite.event.place].filter(Boolean).join(", ") : invite.facilitator.place}
                  </Text>
                ) : null}
                <View className="min-h-[32px] flex-1" />
                <Pressable accessibilityRole="button" onPress={() => setStep("who")} className={`${main} active:opacity-80`}>
                  <Text className="text-[17px] font-bold text-primary-foreground">{t("regRightHelper")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => { setInvite(null); setCodeText(""); }} className={`mt-item ${quiet}`}>
                  <Text className="text-[17px] font-semibold text-foreground">{t("regOtherCode")}</Text>
                </Pressable>
              </>
            ) : null}

            {step === "who" ? (
              <>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regWhoTitle")}</Text>
                <View accessibilityRole="radiogroup" className="mt-group gap-item">
                  {choice("tribe-member", details.kind === "tribe", t("regWhoTribe"), t("regWhoTribeSub"), () => {
                    setDetails((d) => ({ ...d, kind: "tribe" }));
                    setStep("tribe");
                  })}
                  {choice("individual", details.kind === "individual", t("regWhoIndividual"), t("regWhoIndividualSub"), () => {
                    // An individual farmer is asked for neither tribe nor land, and none stays from an earlier answer.
                    setDetails((d) => ({ ...d, kind: "individual", tribe: null, land: null }));
                    setTicked([]);
                    setStep("details");
                  })}
                </View>
              </>
            ) : null}

            {step === "tribe" ? (
              <>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regTribeTitle")}</Text>
                <View accessibilityRole="radiogroup" className="mt-group gap-stack">
                  {MINDORO_TRIBES.map((name) =>
                    choice(`tribe-${name}`, details.tribe === name, name, null, () => {
                      setDetails((d) => ({ ...d, tribe: name }));
                      setStep("land");
                    }),
                  )}
                </View>
              </>
            ) : null}

            {step === "land" ? (
              <>
                {details.tribe ? <Text className="text-[15px] font-semibold text-muted-foreground">{details.tribe}</Text> : null}
                <Text className="mt-stack text-[28px] font-bold leading-[34px] text-foreground">{t("regLandTitle")}</Text>
                <View accessibilityRole="radiogroup" className="mt-group gap-item">
                  {choice("land-titled", details.land === "titled", t("regLandTitled"), t("regLandTitledSub"), () => {
                    setDetails((d) => ({ ...d, land: "titled" }));
                    setStep("details");
                  })}
                  {choice("land-ancestral", details.land === "ancestral", t("regLandAncestral"), t("regLandAncestralSub"), () => {
                    setDetails((d) => ({ ...d, land: "ancestral" }));
                    setStep("details");
                  })}
                </View>
              </>
            ) : null}

            {step === "details" ? (
              <>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regDetailsTitle")}</Text>
                <Text className={label}>{t("regFullName")}</Text>
                <Input value={details.fullName} onChangeText={set("fullName")} accessibilityLabel={t("regFullName")} autoCapitalize="words" autoCorrect={false} autoComplete={assisted ? "off" : "name"} maxLength={120} className="min-h-[56px] text-[17px]" />
                {fieldWrong("fullName") ? <Text className={wrongText}>{t("regNameWrong")}</Text> : null}
                <Text className={label}>{t("regPhone")}</Text>
                <Input value={details.phone} onChangeText={set("phone")} accessibilityLabel={t("regPhone")} keyboardType="phone-pad" autoComplete={assisted ? "off" : "tel"} maxLength={24} className="min-h-[56px] text-[17px]" />
                {fieldWrong("phone") ? <Text className={wrongText}>{t("regPhoneWrong")}</Text> : null}
                <Text className={label}>{t("regEmail")}</Text>
                <Input value={details.email} onChangeText={set("email")} accessibilityLabel={t("regEmail")} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete={assisted ? "off" : "email"} maxLength={254} className="min-h-[56px] text-[17px]" />
                {fieldWrong("email") ? <Text className={wrongText}>{t("regEmailWrong")}</Text> : null}
                <View className="min-h-[32px] flex-1" />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setTried(true);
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

            {step === "terms" && invite ? (
              <>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regTermsTitle")}</Text>
                {invite.operator ? <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("regOperator").replace("{name}", invite.operator)}</Text> : null}
                <View className="mt-inset rounded-card bg-card p-inset">
                  <Text selectable className="text-[17px] leading-[24px] text-foreground">{invite.terms[locale]}</Text>
                </View>
                <Text className="mb-stack mt-group text-[15px] leading-[21px] text-muted-foreground">{t("regTickHint")}</Text>
                {shown.map((d) => {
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
                        {d[locale]}{d.required || d.whenCommunity ? "" : ` (${t("optional")})`}
                      </Text>
                    </Pressable>
                  );
                })}
                {offlineBox}
                {problem ? <Text className="mt-inset text-[15px] font-semibold leading-[21px] text-destructive">{problem}</Text> : null}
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
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regDoneTitle")}</Text>
                {done.name ? <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{done.name}</Text> : null}
                <Text className="mt-group text-[15px] font-semibold text-muted-foreground">{t("regYourId")}</Text>
                <Text selectable adjustsFontSizeToFit numberOfLines={1} className="mt-inline text-[48px] font-bold leading-[58px] text-foreground" style={{ fontFamily: mono }}>
                  {groupFarmerId(done.farmerId)}
                </Text>
                <Text className="mt-inset text-[17px] font-semibold leading-[24px] text-foreground">{t("regWriteDown")}</Text>
                {done.facilitator ? (
                  <Text className="mt-inset text-[17px] leading-[24px] text-foreground">
                    {t("regYourFacilitator").replace("{name}", done.facilitator.name || groupFarmerId(done.facilitator.id)).replace("{id}", groupFarmerId(done.facilitator.id))}
                  </Text>
                ) : null}
                <View className="min-h-[32px] flex-1" />
                {assisted ? (
                  <>
                    <Pressable accessibilityRole="button" onPress={() => fresh(invite?.code ?? "")} className={`${main} active:opacity-80`}>
                      <Text className="text-[17px] font-bold text-primary-foreground">{t("regNext")}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={leave} className={`mt-item ${quiet}`}>
                      <Text className="text-[17px] font-semibold text-foreground">{t("regFinished")}</Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Pressable accessibilityRole="button" onPress={leave} className={`${main} active:opacity-80`}>
                      <Text className="text-center text-[17px] font-bold text-primary-foreground">{t("regToLand")}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        // An assistant's phone: the person who just registered does not stay on it.
                        await forgetRegistered(done.farmerId).catch(() => {});
                        fresh(invite?.code ?? "");
                      }}
                      className={`mt-item ${quiet}`}
                    >
                      <Text className="text-[17px] font-semibold text-foreground">{t("regNext")}</Text>
                    </Pressable>
                  </>
                )}
              </>
            ) : null}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
