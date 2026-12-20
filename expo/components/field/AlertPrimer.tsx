import AsyncStorage from "@react-native-async-storage/async-storage";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { alertsState, askAlerts } from "@/lib/field/alarm";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const SEEN = "bst-field/alerts-explained";

/** Once per phone, after the first sign-in: says what the sound is for, then lets the phone ask. */
export function AlertPrimer() {
  const t = useT();
  const c = useThemeColors();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      if ((await alertsState()) !== "ask") return;
      if (await AsyncStorage.getItem(SEEN).catch(() => "1")) return;
      if (live) setOpen(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  const go = () => {
    setOpen(false);
    AsyncStorage.setItem(SEEN, "1").catch(() => {});
    // After the sheet is gone, so the phone's question never sits on top of it.
    setTimeout(() => void askAlerts(), 500);
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={go}>
      <View className="flex-1 items-center justify-center bg-black/60 px-margin">
        <View className="w-full max-w-[420px] rounded-card bg-background p-margin">
          <SymbolView {...symbolProps("bell.fill")} size={40} tintColor={c.primary} />
          <Text className="mt-item text-[22px] font-bold leading-[28px] text-foreground">{t("alertsTitle")}</Text>
          <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("alertsBody")}</Text>
          <Pressable accessibilityRole="button" onPress={go} className="mt-group min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
            <Text className="text-[17px] font-bold text-primary-foreground">{t("gpsContinue")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
