import { SymbolView } from "expo-symbols";
import { Linking, Modal, Platform, Pressable, ScrollView, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { APP_VERSION } from "@/lib/field/appVersion";
import { updateDue, whatsNewDue } from "@/lib/field/release";
import { activeFarmer, updateSettings, useField } from "@/lib/field/store";
import { useSync } from "@/lib/field/sync";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const primary = "min-h-[60px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";

/**
 * Over every screen, for whoever is signed in: once after an update, what is new in this version; and whenever
 * the back office offers a newer app, the way to download it. It waits while the terms or a send are on screen.
 */
export function UpdateNotice() {
  const t = useT();
  const c = useThemeColors();
  const toast = useToast();
  const field = useField();
  const { ask, watching } = useSync();
  const me = activeFarmer(field);
  const { settings } = field;
  const free = field.ready && field.entered && me != null && !me.termsDue && !ask && !watching;
  const news = free && whatsNewDue(settings.seenVersion, APP_VERSION, true);
  const info = settings.appInfo ?? null;
  const update = free && !news && info != null && updateDue(info, APP_VERSION, settings.updateSnooze, Date.now());
  const later = () => {
    if (news) updateSettings({ seenVersion: APP_VERSION });
    else if (info) updateSettings({ updateSnooze: { version: info.version, at: Date.now() } });
  };
  const notes = news ? [t("news1"), t("news2"), t("news3")] : (info?.notes[settings.language] ?? info?.notes.en ?? []);

  return (
    <Modal visible={news || update} transparent animationType="fade" onRequestClose={later}>
      <View className="flex-1 items-center justify-center bg-black/60 px-margin">
        <View testID="update-notice" className="max-h-[86%] w-full max-w-[420px] rounded-card bg-background p-margin">
          <ScrollView>
            <SymbolView {...symbolProps(news ? "party.popper" : "square.and.arrow.down")} size={40} tintColor={c.primary} />
            <Text className="mt-item text-[28px] font-bold leading-[34px] text-foreground">{t(news ? "newsTitle" : "updTitle")}</Text>
            <Text className="mt-inline text-[15px] font-semibold text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              {news ? t("termsNewVersion").replace("{v}", APP_VERSION) : t("updVersion").replace("{v}", info?.version ?? "").replace("{c}", APP_VERSION)}
            </Text>
            {notes.length ? (
              <View className="mt-inset gap-stack">
                {news ? null : <Text className="text-[15px] font-semibold text-muted-foreground">{t("updChanges")}</Text>}
                {notes.map((line) => (
                  <View key={line} className="flex-row gap-stack">
                    <View className="mt-[9px] h-[6px] w-[6px] rounded-full bg-primary" />
                    <Text className="flex-1 text-[17px] leading-[24px] text-foreground">{line}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {news ? null : (
              <Text className="mt-inset text-[15px] leading-[21px] text-muted-foreground">
                {t("updKeeps")}{Platform.OS === "ios" ? "" : ` ${t("updAndroid")}`}
              </Text>
            )}
          </ScrollView>
          <View className="mt-group gap-item">
            {news ? (
              <Pressable accessibilityRole="button" onPress={later} className={primary}>
                <Text className="text-[17px] font-bold text-primary-foreground">{t("newsOk")}</Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (info) Linking.openURL(info.url).catch(() => toast.show({ message: t("linkFailed") }));
                  }}
                  className={primary}
                >
                  <Text className="text-[17px] font-bold text-primary-foreground">{t("updDownload")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={later} className={quiet}>
                  <Text className="text-[17px] font-semibold text-foreground">{t("updLater")}</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}
