import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import { formatCount, formatHa } from "@/lib/field/areas";
import type { Person, Totals } from "@/lib/field/helper";
import { personNeed } from "@/lib/field/helper";
import { groupFarmerId } from "@/lib/field/rules";
import { useT } from "@/lib/i18n";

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

/** One registered person: name, ID and counts, and a mark when they need their helper's support. */
export function PersonRow({ person, trailing }: { person: Person; trailing?: string }) {
  const t = useT();
  const need = personNeed(person);
  return (
    <View className="min-h-[64px] flex-row items-center gap-item py-stack">
      <View className="flex-1">
        <Text className="text-[17px] font-semibold text-foreground">{person.name || groupFarmerId(person.id)}</Text>
        <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {groupFarmerId(person.id)}{person.withdrawn ? ` · ${t("hWithdrawn")}` : ""}
        </Text>
        {trailing === undefined ? (
          <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            {t("hPersonLine").replace("{p}", formatCount(person.plots)).replace("{h}", formatHa(person.areaM2)).replace("{c}", formatCount(person.registered))}
          </Text>
        ) : null}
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

/** Shown on a helper page that has no figures to show: they are private and never kept on the phone. */
export function NoFigures() {
  const t = useT();
  return <Text className="p-margin text-[17px] leading-[24px] text-foreground">{t("hNeedsInternet")}</Text>;
}
