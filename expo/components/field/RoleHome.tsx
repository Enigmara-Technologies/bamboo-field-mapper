import { useRouter, type Href } from "expo-router";
import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAdmin } from "@/components/field/AdminParts";
import { FarmerSheet } from "@/components/field/FarmerSheet";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { waitingPlots } from "@/lib/field/areas";
import { dashboardEstimate } from "@/lib/field/helper";
import { needsHelper } from "@/lib/field/network";
import { useHelperFresh } from "@/lib/field/useHelperFresh";
import { homeTiles, type Tile } from "@/lib/field/release";
import { farmerRecords, formatMoney, groupFarmerId, waitingToSend } from "@/lib/field/rules";
import { activeFarmer, useField } from "@/lib/field/store";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const DASHBOARD = "https://www.bamboosynergytec.com/dashboard";
const mono = Platform.select({ ios: "Menlo", default: "monospace" });

const tiles: Record<Tile, { icon: SFSymbol; android?: AndroidSymbol; title: Key; sub: Key; to?: Href; helper?: boolean }> = {
  codes: { icon: "qrcode", title: "homeCodes", sub: "homeCodesSub", to: "/helper", helper: true },
  people: { icon: "person.2", title: "hMyPeople", sub: "homePeopleSub", to: "/helper-people", helper: true },
  facilitators: { icon: "person.3", title: "hMyFacilitators", sub: "homeFacilitatorsSub", to: "/helper-facilitators", helper: true },
  incentives: { icon: "banknote", title: "hMyIncentives", sub: "homeIncentivesSub", to: "/helper-incentives", helper: true },
  badge: { icon: "person.text.rectangle", android: "badge", title: "homeBadge", sub: "homeBadgeSub", to: "/badge" },
  vault: { icon: "folder", title: "homeVault", sub: "homeVaultSub", to: "/vault" },
  land: { icon: "leaf.fill", title: "homeLand", sub: "homeLandSub", to: "/walk" },
  plots: { icon: "map.fill", title: "plots", sub: "homePlotsSub", to: "/areas" },
  saved: { icon: "tray.fill", title: "saved", sub: "allSent", to: "/saved" },
  handover: { icon: "person.badge.plus", android: "person_add", title: "homeHandover", sub: "homeHandoverSub" },
  dashboard: { icon: "safari", title: "homeDashboard", sub: "homeDashboardSub" },
  settings: { icon: "gearshape.fill", title: "settings", sub: "homeSettingsSub", to: "/settings" },
  admin: { icon: "chart.bar", title: "aTitle", sub: "aTileSub", to: "/admin" },
  account: { icon: "person.crop.circle", android: "account_circle", title: "aAccount", sub: "aAccountSub", to: "/helper" },
};

/**
 * The main menu, where everyone lands after signing in and where every page leads back to. Farmers and tribe members
 * find their land tools; Facilitators and Ambassadors their codes, people and incentives first, and can also record
 * land or let a farmer record on this phone; BST members their dashboard.
 */
export function RoleHome() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const field = useField();
  // A signed-in helper sees their estimate here, kept fresh while this page is shown.
  const helper = useHelperFresh();
  // Whether the signed-in BST account is an admin's is the back office's answer, never the role kept on this phone.
  const admin = useAdmin();
  const me = activeFarmer(field);
  const [sheet, setSheet] = useState(false);
  // A farmer who has not said yet who helped them sign up says it before the land tools open.
  const [asking, setAsking] = useState<Href | null>(null);
  // A Facilitator or Ambassador hands the phone to a farmer, who signs in with their own BST ID.
  const [handing, setHanding] = useState(false);
  if (!me) return null;
  const isHelper = me.role === "facilitator" || me.role === "ambassador";
  const list = homeTiles(me.role, helper.status === "in" ? (admin.admin === true ? "admin" : "in") : helper.status === "out" ? "out" : undefined);
  const waiting = waitingToSend(farmerRecords(field.records, me.id)).length + waitingPlots(field.areas).filter((a) => a.farmerId === me.id).length;
  const est = helper.dashboard ? dashboardEstimate(helper.dashboard) : null;

  const open = (key: Tile) => {
    const tile = tiles[key];
    if (key === "handover") return setHanding(true);
    if (!tile.to) {
      Linking.openURL(DASHBOARD).catch(() => toast.show({ message: t("linkFailed") }));
      return;
    }
    if ((key === "land" || key === "plots") && needsHelper(me, field.helpers)) return setAsking(tile.to);
    // The private pages open only after the helper has signed in with their BST account.
    router.push(tile.helper && helper.status !== "in" ? "/helper" : tile.to);
  };
  const roleName = isHelper ? t(me.role as "facilitator" | "ambassador") : me.role === "user" ? t("roleUser") : me.role === "farmer" ? t("farmer") : null;

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }}>
        <View className="flex-row items-start gap-item">
          <Pressable accessibilityRole="button" accessibilityLabel={`${me.name || me.id} ${groupFarmerId(me.id)}`} onPress={() => setSheet(true)} className="min-h-[48px] flex-1 active:opacity-70">
            {roleName ? <Text className="text-[15px] font-semibold text-primary">{roleName}</Text> : null}
            <Text className="mt-inline text-[28px] font-bold leading-[34px] text-foreground">{t("homeHello").replace("{name}", me.name || groupFarmerId(me.id))}</Text>
            <Text className="mt-inline text-[15px] text-muted-foreground" style={{ fontFamily: mono }}>{groupFarmerId(me.id)}</Text>
          </Pressable>
        </View>

        <View className="mt-group gap-item">
          {list.map((key, i) => {
            const tile = tiles[key];
            const first = i === 0;
            const sub = key === "saved" && waiting
              ? t("homeSavedSub").replace("{n}", String(waiting))
              : key === "incentives" && est && helper.dashboard
                ? t("homeIncentivesEst").replace("{a}", formatMoney(est.monthly, helper.dashboard.currency))
                : t(tile.sub);
            return (
              <Pressable
                key={key}
                testID={`home-${key}`}
                accessibilityRole="button"
                onPress={() => open(key)}
                className={first ? "min-h-[84px] flex-row items-center gap-item rounded-card bg-primary px-inset py-item active:opacity-80" : "min-h-[68px] flex-row items-center gap-item rounded-card bg-card px-inset py-item active:bg-secondary"}
              >
                <SymbolView {...symbolProps(tile.icon, tile.android ? { android: tile.android } : {})} size={first ? 30 : 24} tintColor={first ? c.primaryForeground : c.foreground} />
                <View className="flex-1">
                  <Text className={first ? "text-[20px] font-bold leading-[26px] text-primary-foreground" : "text-[17px] font-semibold leading-[22px] text-foreground"}>{t(tile.title)}</Text>
                  <Text className={first ? "mt-inline text-[15px] leading-[20px] text-primary-foreground" : "mt-inline text-[15px] leading-[20px] text-muted-foreground"}>{sub}</Text>
                </View>
                <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={first ? c.primaryForeground : c.mutedForeground} />
              </Pressable>
            );
          })}
        </View>
        {me.role === "user" ? <Text className="mt-inset text-[15px] leading-[21px] text-muted-foreground">{t("homeUserHint")}</Text> : null}
        {isHelper && helper.status === "out" ? <Text className="mt-inset text-[15px] leading-[21px] text-muted-foreground">{t("homeHelperHint")}</Text> : null}
      </ScrollView>
      <FarmerSheet
        open={sheet || asking != null || handing}
        askHelper={asking != null}
        switching={handing}
        onClose={() => {
          setSheet(false);
          setAsking(null);
          setHanding(false);
        }}
        onHelper={() => {
          const to = asking;
          setAsking(null);
          if (to) router.push(to);
        }}
        onHelperPages={() => {
          setSheet(false);
          router.push("/helper");
        }}
      />
    </View>
  );
}
