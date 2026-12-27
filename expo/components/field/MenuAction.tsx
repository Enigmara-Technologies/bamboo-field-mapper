import { Stack, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable } from "react-native";

import { Text } from "@/components/ui/Text";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/**
 * In the title bar of every page: one tap back to the main menu, from however deep the person went.
 * It carries the word as well as the picture: many of the people using the app are new to phones.
 */
export function MenuAction() {
  const t = useT();
  const c = useThemeColors();
  const router = useRouter();
  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("home")}
            onPress={() => (router.canDismiss() ? router.dismissAll() : router.replace("/"))}
            className="min-h-[48px] min-w-[48px] flex-row items-center justify-center gap-inline px-stack active:opacity-60"
          >
            <SymbolView {...symbolProps("house.fill")} size={20} tintColor={c.foreground} />
            <Text className="text-[15px] font-semibold text-foreground">{t("home")}</Text>
          </Pressable>
        ),
      }}
    />
  );
}
