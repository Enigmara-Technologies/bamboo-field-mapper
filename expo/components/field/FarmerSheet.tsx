import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HelperPicker } from "@/components/field/HelperPicker";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { needsHelper } from "@/lib/field/network";
import { farmerRecords, groupFarmerId, normaliseFarmerId, validFarmerId, waitingToSend } from "@/lib/field/rules";
import { activeFarmer, setHelper, signIn, signOut, useField } from "@/lib/field/store";
import { runSync } from "@/lib/field/sync";
import { success } from "@/lib/haptics";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });
const primaryButton = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4";

/**
 * Who holds the phone. Everyone signs in the same way, with their BST ID and name: what they are at BST decides
 * what they find afterwards. Signing in needs no internet; signing out removes nothing, so the next person can start
 * at once and the first person's records are still sent under their own ID.
 */
interface Props {
  open: boolean;
  onClose: () => void;
  /** A Facilitator or Ambassador hands the phone to a farmer: the sign-in shows although someone is signed in. */
  switching?: boolean;
  /** Offer the sign-in with email and password, for a Facilitator or Ambassador who does not know their BST ID. */
  onEmail?: () => void;
  /** Open the pages for Facilitators and Ambassadors. */
  onHelperPages?: () => void;
  /** Open straight on the "who helped you" question for the signed-in farmer. */
  askHelper?: boolean;
  /** The signed-in farmer has answered it. */
  onHelper?: () => void;
}

export function FarmerSheet({ open, onClose, switching, onEmail, onHelperPages, askHelper, onHelper }: Props) {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const field = useField();
  const current = activeFarmer(field);
  // While the sheet slides away it keeps showing what it showed when it was closed.
  const shown = useRef(current);
  if (open) shown.current = current;
  // Handing the phone over: the person signed in now is not the one who signs in next. Kept while the sheet slides away.
  const handing = useRef(Boolean(switching));
  if (open) handing.current = Boolean(switching);
  const farmer = handing.current ? null : shown.current;
  const others = handing.current ? field.settings.farmers.filter((f) => f.id !== field.settings.farmerId) : field.settings.farmers;
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setId("");
    setName("");
    setPicking(Boolean(askHelper) && !switching);
  }, [open, askHelper, switching]);

  const cleanId = normaliseFarmerId(id);
  const cleanName = name.trim().replace(/\s+/g, " ");
  const idOk = validFarmerId(cleanId);
  // Nobody is asked what they are, or who helped them: the back office knows, and a farmer says it before recording.
  const valid = cleanName.length >= 2 && idOk;
  const helperName = (h: { id: string; name: string }) => h.name || field.helpers.find((x) => x.id === h.id)?.name || groupFarmerId(h.id);

  const start = async (who: { id: string; name: string }) => {
    // Close first, so the sheet leaves as the form it was.
    onClose();
    try {
      await signIn(who);
      success();
      runSync();
    } catch {
      toast.show({ message: t("notSaved") });
    }
  };

  const padding = { paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, flexGrow: 1 };
  const waiting = farmer ? waitingToSend(farmerRecords(field.records, farmer.id)).length : 0;

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        {picking && farmer ? (
          <HelperPicker
            farmerId={farmer.id}
            onBack={() => {
              setPicking(false);
              // Opened only for this question: leaving it unanswered leaves the sheet.
              if (askHelper) onClose();
            }}
            onPick={(h) => {
              setPicking(false);
              setHelper(farmer.id, h).then(onHelper, () => toast.show({ message: t("notSaved") }));
            }}
          />
        ) : farmer ? (
          <ScrollView className="flex-1 bg-background" contentContainerStyle={padding}>
            <Text className="text-[15px] font-semibold text-muted-foreground">{t("signedInAs")}</Text>
            <Text className="mt-inline text-[28px] font-bold leading-[34px] text-foreground">{farmer.name || farmer.id}</Text>
            <Text className="mt-inline text-[17px] text-muted-foreground" style={{ fontFamily: mono }}>
              {farmer.temporary ? `${t("temporaryId")} ` : ""}{groupFarmerId(farmer.id)}
            </Text>
            {farmer.stats?.status === "unknown" || farmer.stats?.status === "pending" ? (
              <View className="mt-inset flex-row items-center gap-stack rounded-control bg-secondary px-inset py-item">
                <SymbolView {...symbolProps("info.circle")} size={22} tintColor={c.foreground} />
                <Text className="flex-1 text-[15px] leading-[21px] text-foreground">
                  {t(farmer.stats.status === "unknown" ? "farmerUnknown" : "farmerPending")}
                </Text>
              </View>
            ) : null}
            {farmer.helperRefused ? (
              <View className="mt-inset flex-row items-center gap-stack rounded-control bg-destructive/10 px-inset py-item">
                <SymbolView {...symbolProps("exclamationmark.triangle.fill")} size={22} tintColor={c.destructive} />
                <Text className="flex-1 text-[15px] font-semibold leading-[21px] text-destructive">{t("helperRefused")}</Text>
              </View>
            ) : null}
            {farmer.helper ? (
              <View className="mt-inset">
                <Text className="text-[15px] font-semibold text-muted-foreground">{t("yourFacilitator")}</Text>
                <Text className="mt-inline text-[17px] font-semibold text-foreground">{helperName(farmer.helper)} ({groupFarmerId(farmer.helper.id)})</Text>
                {farmer.helperSent ? null : <Text className="mt-inline text-[13px] leading-[18px] text-muted-foreground">{t("helperWaiting")}</Text>}
              </View>
            ) : needsHelper(farmer, field.helpers) ? (
              <Pressable accessibilityRole="button" onPress={() => setPicking(true)} className="mt-inset min-h-[56px] flex-row items-center gap-item rounded-control bg-secondary px-inset active:opacity-70">
                <Text className="flex-1 text-[17px] font-semibold text-foreground">{t("helperQuestion")}</Text>
                <Text className="text-[15px] text-muted-foreground">{t("helperChoose")}</Text>
                <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
              </Pressable>
            ) : null}
            {onHelperPages && (farmer.role === "facilitator" || farmer.role === "ambassador") ? (
              <Pressable accessibilityRole="button" onPress={onHelperPages} className="mt-item min-h-[56px] flex-row items-center gap-item rounded-control bg-secondary px-inset active:opacity-70">
                <SymbolView {...symbolProps("person.3")} size={22} tintColor={c.foreground} />
                <Text className="flex-1 text-[17px] font-semibold text-foreground">{t("helperPages")}</Text>
                <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
              </Pressable>
            ) : null}
            <Text className="mt-group text-[17px] leading-[24px] text-foreground">
              {waiting ? t("yourWaiting").replace("{n}", String(waiting)) : t("yourAllSent")}
            </Text>
            <Text className="mt-inset text-[17px] font-semibold leading-[24px] text-foreground">{t("handOverRule")}</Text>
            <View className="min-h-[24px] flex-1" />
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                await signOut();
                runSync();
                toast.show({ message: t("signedOut") });
              }}
              className={`${primaryButton} active:opacity-80`}
            >
              <Text className="text-center text-[17px] font-bold text-primary-foreground">{t("signOut")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onClose} className="mt-item min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
              <Text className="text-[17px] font-semibold text-foreground">{t("close")}</Text>
            </Pressable>
          </ScrollView>
        ) : (
          <FlatList
            className="flex-1 bg-background"
            data={others}
            keyExtractor={(f) => f.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={padding}
            ListHeaderComponent={
              <View>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t(handing.current ? "switchTitle" : "signInTitle")}</Text>
                <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t(handing.current ? "switchBody" : "signInBody")}</Text>
                {others.length ? (
                  <Text className="mb-stack mt-group text-[15px] font-semibold text-muted-foreground">{t("onThisPhoneBefore")}</Text>
                ) : null}
              </View>
            }
            ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" onPress={() => start({ id: item.id, name: item.name })} className="min-h-[64px] flex-row items-center gap-item active:bg-secondary">
                <SymbolView {...symbolProps("person.fill")} size={24} tintColor={c.foreground} />
                <View className="flex-1">
                  <Text className="text-[17px] font-semibold text-foreground">{item.name || item.id}</Text>
                  {item.name ? <Text className="text-[13px] text-muted-foreground" style={{ fontFamily: mono }}>{groupFarmerId(item.id)}</Text> : null}
                </View>
                <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
              </Pressable>
            )}
            ListFooterComponent={
              <View>
                <Text className="mb-item mt-group text-[15px] font-semibold text-muted-foreground">{t("newOnPhone")}</Text>
                <Text className="mb-inline text-[15px] font-semibold text-foreground">{t("farmerId")}</Text>
                <Input
                  value={id}
                  onChangeText={setId}
                  placeholder={t("farmerIdPlaceholder")}
                  accessibilityLabel={t("farmerId")}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={14}
                  className="min-h-[56px] text-[17px]"
                  style={{ fontFamily: mono }}
                />
                <Text className={cleanId.length >= 8 && !idOk ? "mb-item mt-inline text-[15px] leading-[21px] text-destructive" : "mb-item mt-inline text-[15px] leading-[21px] text-muted-foreground"}>
                  {t("farmerIdRule")}
                </Text>
                <Text className="mb-inline text-[15px] font-semibold text-foreground">{t("yourName")}</Text>
                <Input
                  value={name}
                  onChangeText={setName}
                  placeholder={t("yourNamePlaceholder")}
                  accessibilityLabel={t("yourName")}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                  className="min-h-[56px] text-[17px]"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !valid }}
                  disabled={!valid}
                  onPress={() => start({ id: cleanId, name: cleanName })}
                  className={valid ? `mt-inset ${primaryButton} active:opacity-80` : `mt-inset ${primaryButton} opacity-40`}
                >
                  <Text className="text-[17px] font-bold text-primary-foreground">{t("signIn")}</Text>
                </Pressable>
                {onEmail && !handing.current ? (
                  <Pressable accessibilityRole="button" onPress={onEmail} className="mt-item min-h-[48px] justify-center rounded-control active:opacity-70">
                    <Text className="text-center text-[15px] font-semibold leading-[21px] text-primary">{t("signInEmail")}</Text>
                  </Pressable>
                ) : null}
                <Text className="mt-inset text-[15px] leading-[21px] text-muted-foreground">{t("handOverRule")}</Text>
                <Pressable accessibilityRole="button" onPress={onClose} className="mt-group min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
                  <Text className="text-[17px] font-semibold text-foreground">{t("cancel")}</Text>
                </Pressable>
              </View>
            }
          />
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
