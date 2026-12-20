import { Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { estimateEarnings, formatMoney } from "@/lib/field/rules";
import { useT, type Key } from "@/lib/i18n";

interface Props {
  open: boolean;
  onClose: () => void;
  clumps: number;
  waiting: number;
  /** Null until the server has told the phone. */
  approved: number | null;
  ratePerClump: number;
  /** True while the phone still shows the standard amount, not one received from BST. */
  rateIsDefault: boolean;
  currency: string;
  months: number;
}

const notes: Key[] = ["earningsNote1", "earningsNote2", "earningsNote3", "earningsNote4"];

/** What the farmer could earn, and what has to be true before any of it is paid. */
export function EarningsSheet({ open, onClose, clumps, waiting, approved, ratePerClump, rateIsDefault, currency, months }: Props) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { monthly, total } = estimateEarnings(clumps, ratePerClump, months);
  const rows: [string, string][] = [
    [t("earningsSpots"), String(clumps)],
    ...(waiting ? ([[t("earningsWaiting"), String(waiting)]] as [string, string][]) : []),
    ...(approved != null ? ([[t("earningsApproved"), String(approved)]] as [string, string][]) : []),
    [t("earningsRate"), formatMoney(ratePerClump, currency)],
    [t("earningsTotal").replace("{m}", String(months)), `≈ ${formatMoney(total, currency)}`],
  ];

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}
      >
        <Text className="text-[15px] font-semibold text-muted-foreground">{t("earningsTitle")}</Text>
        <View className="mt-stack flex-row flex-wrap items-baseline gap-stack">
          <Text className="text-[44px] font-bold leading-[52px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>≈ {formatMoney(monthly, currency)}</Text>
          <Text className="text-[17px] font-semibold text-muted-foreground">{t("earningsMonth")}</Text>
        </View>
        <Text className="mt-inset text-[17px] leading-[24px] text-foreground">{t("earningsWhy")}</Text>

        <View className="mt-group">
          {rows.map(([label, value], i) => (
            <View key={label}>
              {i ? <View className="h-hairline bg-border" /> : null}
              <View className="min-h-[52px] flex-row items-center gap-item py-stack">
                <Text className="flex-1 text-[17px] text-foreground">{label}</Text>
                <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>
              </View>
            </View>
          ))}
        </View>
        {rateIsDefault ? <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground">{t("earningsRateDefault")}</Text> : null}

        <View className="mt-group rounded-card bg-secondary p-inset">
          <Text className="text-[17px] font-bold text-foreground">{t("earningsNoteTitle")}</Text>
          {notes.map((key) => (
            <Text key={key} className="mt-stack text-[15px] leading-[21px] text-foreground">{t(key)}</Text>
          ))}
        </View>

        <Pressable accessibilityRole="button" onPress={onClose} className="mt-group min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
          <Text className="text-[17px] font-bold text-primary-foreground">{t("close")}</Text>
        </Pressable>
      </ScrollView>
    </Modal>
  );
}
