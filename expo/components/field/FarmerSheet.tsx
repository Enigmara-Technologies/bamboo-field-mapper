import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { farmerRecords, groupFarmerId, normaliseFarmerId, temporaryFarmerId, validFarmerId, waitingToSend } from "@/lib/field/rules";
import { activeFarmer, signIn, signOut, useField } from "@/lib/field/store";
import { runSync } from "@/lib/field/sync";
import { success } from "@/lib/haptics";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });
const primaryButton = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4";

/**
 * Who holds the phone. Signing in needs no internet; signing out removes nothing, so the next farmer can start
 * at once and the first farmer's records are still sent under their own ID.
 */
export function FarmerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const field = useField();
  const current = activeFarmer(field);
  // While the sheet slides away it keeps showing what it showed when it was closed.
  const shown = useRef(current);
  if (open) shown.current = current;
  const farmer = shown.current;
  const [noId, setNoId] = useState(false);
  const [id, setId] = useState("");
  const [name, setName] = useState("");

  useEffect(() => {
    if (!open) return;
    setNoId(false);
    setId("");
    setName("");
  }, [open]);

  const cleanId = normaliseFarmerId(id);
  const cleanName = name.trim().replace(/\s+/g, " ");
  const idOk = validFarmerId(cleanId);
  const valid = cleanName.length >= 2 && (noId || idOk);

  const start = async (who: { id: string; name: string; temporary?: boolean }) => {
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
        {farmer ? (
          <View className="flex-1 bg-background" style={padding}>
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
            <Text className="mt-group text-[17px] leading-[24px] text-foreground">
              {waiting ? t("yourWaiting").replace("{n}", String(waiting)) : t("yourAllSent")}
            </Text>
            <Text className="mt-inset text-[17px] font-semibold leading-[24px] text-foreground">{t("handOverRule")}</Text>
            <View className="flex-1" />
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
          </View>
        ) : (
          <FlatList
            className="flex-1 bg-background"
            data={field.settings.farmers}
            keyExtractor={(f) => f.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={padding}
            ListHeaderComponent={
              <View>
                <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("signInTitle")}</Text>
                <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("signInBody")}</Text>
                {field.settings.farmers.length ? (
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
                {noId ? (
                  <Text className="mb-item text-[15px] leading-[21px] text-muted-foreground">{t("noIdBody")}</Text>
                ) : (
                  <>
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
                  </>
                )}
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
                  onPress={() =>
                    start(noId ? { id: temporaryFarmerId(), name: cleanName, temporary: true } : { id: cleanId, name: cleanName })
                  }
                  className={valid ? `mt-inset ${primaryButton} active:opacity-80` : `mt-inset ${primaryButton} opacity-40`}
                >
                  <Text className="text-[17px] font-bold text-primary-foreground">{t(noId ? "registerMe" : "startRecording")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setNoId(!noId)} className="mt-stack min-h-[48px] items-center justify-center rounded-control active:bg-secondary">
                  <Text className="text-[17px] font-semibold text-primary">{t(noId ? "haveId" : "haveNoId")}</Text>
                </Pressable>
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
