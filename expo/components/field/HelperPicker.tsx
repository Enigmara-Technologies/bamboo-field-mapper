import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { FlatList, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { findHelpers, helperProblem } from "@/lib/field/network";
import { groupFarmerId, normaliseFarmerId } from "@/lib/field/rules";
import { useField } from "@/lib/field/store";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const mono = Platform.select({ ios: "Menlo", default: "monospace" });

interface Props {
  /** The farmer who is choosing, so their own ID is never offered. Empty while the ID is not typed yet. */
  farmerId: string;
  onPick: (helper: { id: string; name: string }) => void;
  onBack: () => void;
}

/**
 * The farmer names the facilitator or ambassador who helped them sign up: from the list kept on the phone,
 * or by the 8-character ID on that person's badge when the list is not here yet.
 */
export function HelperPicker({ farmerId, onPick, onBack }: Props) {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { helpers } = useField();
  const [query, setQuery] = useState("");
  const found = findHelpers(helpers, query, farmerId);
  const typedId = normaliseFarmerId(query);
  const problem = helperProblem(query, farmerId);
  // An ID typed in full can be used even when its owner is not in the phone's list.
  const byId = !problem && !helpers.some((h) => h.id === typedId) ? typedId : null;

  return (
    <FlatList
      className="flex-1 bg-background"
      data={found}
      keyExtractor={(h) => h.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, flexGrow: 1 }}
      ListHeaderComponent={
        <View>
          <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("helperQuestion")}</Text>
          <Text className="mt-stack text-[17px] leading-[24px] text-muted-foreground">{t("helperBody")}</Text>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder={t("helperSearch")}
            accessibilityLabel={t("helperSearch")}
            autoCapitalize="characters"
            autoCorrect={false}
            className="mt-inset min-h-[56px] text-[17px]"
          />
          {problem === "self" ? <Text className="mt-inline text-[15px] leading-[21px] text-destructive">{t("helperSelf")}</Text> : null}
          {byId ? (
            <Pressable accessibilityRole="button" onPress={() => onPick({ id: byId, name: "" })} className="mt-item min-h-[60px] flex-row items-center gap-item rounded-control bg-primary px-inset active:opacity-80">
              <SymbolView {...symbolProps("checkmark")} size={22} tintColor={c.primaryForeground} />
              <Text className="flex-1 text-[17px] font-bold text-primary-foreground">{t("helperUseId").replace("{id}", groupFarmerId(byId))}</Text>
            </Pressable>
          ) : null}
          {!found.length ? (
            <Text className="mt-inset text-[15px] leading-[21px] text-muted-foreground">{t(helpers.length ? "helperNoMatch" : "helperEmpty")}</Text>
          ) : null}
          <View className="h-[8px]" />
        </View>
      }
      ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" onPress={() => onPick({ id: item.id, name: item.name })} className="min-h-[64px] flex-row items-center gap-item py-stack active:bg-secondary">
          <SymbolView {...symbolProps("person.fill")} size={24} tintColor={c.foreground} />
          <View className="flex-1">
            <Text className="text-[17px] font-semibold text-foreground">{item.name}</Text>
            <Text className="text-[13px] leading-[18px] text-muted-foreground">
              {[t(item.role), item.place].filter(Boolean).join(" · ")}
            </Text>
            <Text className="text-[13px] text-muted-foreground" style={{ fontFamily: mono }}>{groupFarmerId(item.id)}</Text>
          </View>
          <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
        </Pressable>
      )}
      ListFooterComponent={
        <View className="mt-group">
          <Pressable accessibilityRole="button" onPress={onBack} className="min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
            <Text className="text-[17px] font-semibold text-foreground">{t("back")}</Text>
          </Pressable>
        </View>
      }
    />
  );
}
