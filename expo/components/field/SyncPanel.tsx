import { SymbolView } from "expo-symbols";
import { Modal, Pressable, View } from "react-native";

import { SendBar, SyncLine } from "@/app/saved";
import { Text } from "@/components/ui/Text";
import { waitingPlots } from "@/lib/field/areas";
import { waitingToSend } from "@/lib/field/rules";
import { activeFarmer, useField } from "@/lib/field/store";
import { closeSyncPanel, later, sendNow, useSync } from "@/lib/field/sync";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const primary = "min-h-[60px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80";
const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";

/**
 * Over every screen: asks the farmer to send when internet is back, then shows how far the send has come and how it ended.
 * Sending goes on when the panel is hidden.
 */
export function SyncPanel() {
  const t = useT();
  const c = useThemeColors();
  const { ask, watching, progress, result } = useSync();
  const field = useField();
  const { records, areas } = field;
  const waiting = waitingToSend(records).length + waitingPlots(areas).length;
  // While the terms are waiting to be agreed to, they come first: the question to send waits behind them.
  const open = (ask || watching) && !activeFarmer(field)?.termsDue;

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={ask ? later : closeSyncPanel}>
      <View className="flex-1 items-center justify-center bg-black/60 px-margin">
        <View testID="sync-panel" className="w-full max-w-[420px] rounded-card bg-background p-margin">
          {ask ? (
            <>
              <SymbolView {...symbolProps("wifi")} size={40} tintColor={c.primary} />
              <Text className="mt-item text-[28px] font-bold leading-[34px] text-foreground">{t("netBackTitle")}</Text>
              <Text className="mt-stack text-[17px] leading-[24px] text-foreground">{t("netBackBody").replace("{n}", String(waiting))}</Text>
              <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("netBackData")}</Text>
              <View className="mt-group gap-item">
                <Pressable accessibilityRole="button" onPress={sendNow} className={primary}>
                  <Text className="text-[17px] font-bold text-primary-foreground">{t("sendNow")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={later} className={quiet}>
                  <Text className="text-[17px] font-semibold text-foreground">{t("later")}</Text>
                </Pressable>
              </View>
            </>
          ) : progress ? (
            <>
              <Text className="text-[22px] font-bold leading-[28px] text-foreground">{t("sending")}</Text>
              <SendBar />
              <Text className="mt-inset text-[15px] leading-[21px] text-muted-foreground">{t("keepOpen")}</Text>
              <Pressable accessibilityRole="button" onPress={closeSyncPanel} className={`mt-group ${quiet}`}>
                <Text className="text-[17px] font-semibold text-foreground">{t("hide")}</Text>
              </Pressable>
            </>
          ) : result ? (
            <>
              <SymbolView {...symbolProps(result.left ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")} size={40} tintColor={result.left ? c.foreground : c.primary} />
              <Text className="mt-item text-[22px] font-bold leading-[28px] text-foreground">
                {result.left ? t("sentSomeTitle").replace("{s}", String(result.sent)).replace("{l}", String(result.left)) : t("sentAllTitle")}
              </Text>
              {result.left ? <SyncLine /> : (
                <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("sentAllBody").replace("{n}", String(result.sent))}</Text>
              )}
              <Pressable accessibilityRole="button" onPress={closeSyncPanel} className={`mt-group ${primary}`}>
                <Text className="text-[17px] font-bold text-primary-foreground">{t("close")}</Text>
              </Pressable>
            </>
          ) : (
            <>
              {/* The phone is still looking for the server. */}
              <Text className="text-[22px] font-bold leading-[28px] text-foreground">{t("sending")}</Text>
              <SyncLine />
              <Pressable accessibilityRole="button" onPress={closeSyncPanel} className={`mt-group ${quiet}`}>
                <Text className="text-[17px] font-semibold text-foreground">{t("hide")}</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}
