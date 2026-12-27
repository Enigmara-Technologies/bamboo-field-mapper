import { SymbolView } from "expo-symbols";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { formatCount, formatHa } from "@/lib/field/areas";
import type { Person, Totals } from "@/lib/field/helper";
import { estimateNotes, personNeed } from "@/lib/field/helper";
import { loadDashboard, useHelper } from "@/lib/field/helperSession";
import { groupFarmerId } from "@/lib/field/rules";
import { useT } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** A short list of a name and its figure on each line. */
export function FigureRows({ rows }: { rows: [string, string][] }) {
  return (
    <View>
      {rows.map(([name, value], i) => (
        <View key={name}>
          {i ? <View className="h-hairline bg-border" /> : null}
          <View className="min-h-[52px] flex-row items-center gap-item py-stack">
            <Text className="flex-1 text-[17px] leading-[22px] text-foreground">{name}</Text>
            <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** People, land and clumps as the back office counts them. Counts only: clumps are never shown as money. */
export function useTotalRows() {
  const t = useT();
  return (x: Totals): [string, string][] => [
    [t("hPeople"), formatCount(x.people)],
    [t("hWithLand"), formatCount(x.peopleWithLand)],
    [t("hPlots"), formatCount(x.plots)],
    [t("hHectares"), formatHa(x.areaM2)],
    [t("hRegistered"), formatCount(x.clumps.registered)],
    [t("hApproved"), formatCount(x.clumps.approved)],
    [t("hWaiting"), formatCount(x.clumps.pending)],
    [t("hRejected"), formatCount(x.clumps.rejected)],
  ];
}

/** The note that stands under every incentive amount. */
export function IncentiveNote() {
  const t = useT();
  return (
    <View className="rounded-card bg-secondary p-inset">
      <Text className="text-[15px] leading-[21px] text-foreground">{t("hNote")}</Text>
    </View>
  );
}

/** One registered person: name, ID and counts, and a mark when they need their helper's support. With `trailing`: their part of an amount. */
export function PersonRow({ person, trailing, note }: { person: Person; trailing?: string; note?: string }) {
  const t = useT();
  const need = personNeed(person);
  const counts = "text-[15px] leading-[21px] text-muted-foreground";
  return (
    <View className="min-h-[64px] flex-row items-center gap-item py-stack">
      <View className="flex-1">
        <Text className="text-[17px] font-semibold text-foreground">{person.name || groupFarmerId(person.id)}</Text>
        <Text className={counts} style={{ fontVariant: ["tabular-nums"] }}>
          {groupFarmerId(person.id)}{person.withdrawn ? ` · ${t("hWithdrawn")}` : ""}
        </Text>
        <Text className={counts} style={{ fontVariant: ["tabular-nums"] }}>
          {trailing === undefined
            ? t("hPersonLine").replace("{p}", formatCount(person.plots)).replace("{h}", formatHa(person.areaM2)).replace("{c}", formatCount(person.registered)).replace("{a}", formatCount(person.approved))
            : t("hEstPersonLine").replace("{c}", formatCount(person.registered)).replace("{a}", formatCount(person.approved))}
        </Text>
        {note ? <Text className={counts} style={{ fontVariant: ["tabular-nums"] }}>{note}</Text> : null}
      </View>
      {trailing !== undefined ? (
        <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{trailing}</Text>
      ) : need ? (
        <View className="rounded-control bg-destructive/10 px-item py-inline">
          <Text className="text-[13px] font-semibold text-destructive">
            {need === "rejected" ? t("needRejected").replace("{n}", formatCount(person.rejected)) : t("hNoLand")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The mark on every amount the phone worked out from clump counts. */
export function EstimateBadge() {
  const t = useT();
  return (
    <View className="rounded-control bg-primary/10 px-item py-inline">
      <Text className="text-[13px] font-bold text-primary">{t("hEstimate")}</Text>
    </View>
  );
}

/**
 * An estimated monthly incentive with how it was worked out and what it depends on: clumps still waiting depend on
 * BST's approval, approved ones are paid only in months when the farmer is paid.
 */
export function EstimateCard({ title, amount, calc, rows, total, counts, testID }: {
  title: string;
  amount: string;
  /** "204 clumps × ₱0.80", when the amount has one part. */
  calc?: string;
  /** The parts of the amount: name, how it was worked out, amount. */
  rows?: [string, string, string][];
  total?: string;
  counts: { approved: number; pending: number };
  testID?: string;
}) {
  const t = useT();
  const c = useThemeColors();
  const notes = estimateNotes(counts);
  const small = "flex-1 text-[15px] leading-[21px] text-foreground";
  return (
    <View testID={testID} className="rounded-card bg-card p-inset">
      <View className="flex-row items-center gap-item">
        <Text className="flex-1 text-[15px] font-semibold leading-[21px] text-muted-foreground">{title}</Text>
        <EstimateBadge />
      </View>
      <Text className="mt-stack text-[34px] font-bold leading-[42px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{amount}</Text>
      {calc ? <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{calc}</Text> : null}
      {rows?.map(([name, how, value]) => (
        <View key={name} className="mt-stack flex-row items-center gap-item">
          <View className="flex-1">
            <Text className="text-[15px] font-semibold leading-[21px] text-foreground">{name}</Text>
            <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{how}</Text>
          </View>
          <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>
        </View>
      ))}
      {total ? <Text className="mt-stack text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{total}</Text> : null}
      <View className="mt-inset h-hairline bg-border" />
      {notes.pending ? (
        <View className="mt-stack flex-row gap-stack">
          <SymbolView {...symbolProps("clock")} size={20} tintColor={c.mutedForeground} />
          <Text className={small}>{t("hEstPending").replace("{n}", formatCount(counts.pending))}</Text>
        </View>
      ) : null}
      {notes.approved ? (
        <View className="mt-stack flex-row gap-stack">
          <SymbolView {...symbolProps("checkmark.circle.fill")} size={20} tintColor={c.primary} />
          <Text className={small}>{t("hEstApproved").replace("{n}", formatCount(counts.approved))}</Text>
        </View>
      ) : null}
      {!notes.pending && !notes.approved ? <Text className="mt-stack text-[15px] leading-[21px] text-foreground">{t("hEstNone")}</Text> : null}
    </View>
  );
}

/** Shown on a helper page while its figures are on their way, or when they could not be fetched: they are private and never kept on the phone. */
export function NoFigures() {
  const t = useT();
  const { status, loading, problem } = useHelper();
  if (status === "in" && (loading || !problem)) {
    return (
      <View className="p-margin">
        <View className="h-[20px] w-[180px] rounded-control bg-muted" />
        <View className="mt-item h-[120px] rounded-card bg-muted" />
        <View className="mt-inset h-[52px] rounded-control bg-muted" />
        <View className="mt-stack h-[52px] rounded-control bg-muted" />
      </View>
    );
  }
  return (
    <View className="p-margin">
      <Text className="text-[17px] leading-[24px] text-foreground">{t(status === "in" && problem === "failed" ? "hLoadFailed" : "hNeedsInternet")}</Text>
      {status === "in" ? (
        <Pressable accessibilityRole="button" onPress={() => loadDashboard()} className="mt-inset min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80">
          <Text className="text-[17px] font-bold text-primary-foreground">{t("netRetry")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
