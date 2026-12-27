import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { useT } from "@/lib/i18n";

/** Shown where a page belongs to a BST account and nobody is signed in to one on this phone. */
export function AccountNeeded() {
  const t = useT();
  const router = useRouter();
  return (
    <View className="flex-1 bg-background p-margin">
      <Text className="text-[17px] leading-[24px] text-foreground">{t("accountNeeded")}</Text>
      <Pressable accessibilityRole="button" onPress={() => router.push("/helper")} className="mt-inset min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
        <Text className="text-[17px] font-bold text-primary-foreground">{t("hSignIn")}</Text>
      </Pressable>
    </View>
  );
}
