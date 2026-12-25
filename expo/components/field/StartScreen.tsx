import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FarmerSheet } from "@/components/field/FarmerSheet";
import { Text } from "@/components/ui/Text";
import { activeFarmer, confirmStillMe, signOut, updateSettings, useField } from "@/lib/field/store";
import { needsHelper } from "@/lib/field/network";
import { groupFarmerId } from "@/lib/field/rules";
import { tick } from "@/lib/haptics";
import { languages, useT } from "@/lib/i18n";

// Kept inside the app, not on a server: the first screen must show with no internet.
const picture = require("../../assets/start.jpg");

// The picture's own night green; this screen looks the same in light and dark.
const ground = "bg-[#0e1812] dark:bg-[#0e1812]";
const mainButton = "min-h-[64px] items-center justify-center rounded-control bg-[#52c874] px-4 active:opacity-80 dark:bg-[#52c874]";
const mainLabel = "text-center text-[17px] font-bold text-[#051e0e] dark:text-[#051e0e]";

/**
 * What the app opens on. Whoever holds the phone says who they are before anything can be recorded:
 * the farmer who was signed in continues with one tap, anyone else signs in.
 */
export function StartScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const field = useField();
  const farmer = activeFarmer(field);
  const [sheet, setSheet] = useState(false);
  // A farmer from before this question existed answers it before going on.
  const ask = farmer != null && needsHelper(farmer, field.helpers);

  return (
    <View className={`flex-1 ${ground}`}>
      <Image source={picture} contentFit="cover" contentPosition="bottom" style={{ flex: 1 }} accessibilityLabel="BST Field App, Bamboo Synergy Technologies" />
      <View className="px-margin pt-inset" style={{ paddingBottom: insets.bottom + 16 }}>
        {!field.ready ? (
          <View className="min-h-[64px]" />
        ) : farmer ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => (ask ? setSheet(true) : confirmStillMe())} className={mainButton}>
              <Text numberOfLines={2} className={mainLabel}>{t("startContinue").replace("{name}", farmer.name || groupFarmerId(farmer.id))}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                await signOut();
                setSheet(true);
              }}
              className="mt-item min-h-[56px] items-center justify-center rounded-control bg-white/15 px-4 active:opacity-70"
            >
              <Text className="text-[17px] font-semibold text-white">{t("startNotMe")}</Text>
            </Pressable>
          </>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setSheet(true)} className={mainButton}>
            <Text className={mainLabel}>{t("signIn")}</Text>
          </Pressable>
        )}
        <View className="mt-item flex-row justify-center gap-stack">
          {languages.map((l) => {
            const on = field.settings.language === l.code;
            return (
              <Pressable
                key={l.code}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  tick();
                  updateSettings({ language: l.code });
                }}
                className={on ? "min-h-[44px] min-w-[96px] items-center justify-center rounded-control bg-white/15 px-inset" : "min-h-[44px] min-w-[96px] items-center justify-center rounded-control px-inset active:bg-white/10"}
              >
                <Text className={on ? "text-[15px] font-bold text-white" : "text-[15px] font-semibold text-white/70"}>{l.name}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <FarmerSheet
        open={sheet}
        onClose={() => setSheet(false)}
        askHelper={ask}
        onHelper={() => {
          setSheet(false);
          confirmStillMe();
        }}
      />
    </View>
  );
}
