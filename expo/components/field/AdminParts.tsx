import { useFocusEffect, useRouter } from "expo-router";
import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { addPage, emptyPage, type AdminProblem, type Got, type Paged } from "@/lib/field/admin";
import { failed, type Failed } from "@/lib/field/adminApi";
import { checkAdmin, useHelper } from "@/lib/field/helperSession";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

export const PAGE = 50;
const main = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80";

/** Whether the signed-in account is a BST admin, asked from the back office whenever the page is shown and it is not known yet. */
export function useAdmin() {
  const helper = useHelper();
  const [unreached, setUnreached] = useState(false);
  const ask = useCallback(async () => {
    setUnreached(false);
    setUnreached((await checkAdmin()) === "offline");
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (helper.status === "in" && helper.admin == null) void ask();
    }, [helper.status, helper.admin, ask]),
  );
  return { status: helper.status, admin: helper.status === "in" ? helper.admin : null, unreached, ask };
}

export function AdminSkeleton() {
  return (
    <View className="p-margin">
      <View className="h-[20px] w-[160px] rounded-control bg-muted" />
      <View className="mt-item h-[44px] w-[220px] rounded-control bg-muted" />
      <View className="mt-group h-[52px] rounded-control bg-muted" />
      <View className="mt-stack h-[52px] rounded-control bg-muted" />
      <View className="mt-stack h-[52px] rounded-control bg-muted" />
    </View>
  );
}

const problemText: Record<AdminProblem, Key> = {
  offline: "aOffline", ended: "aEnded", not_admin: "aNotAdmin", invalid: "aInvalid", unknown: "aUnknown", failed: "aFailed",
};
/** Why figures are missing, in plain words, with a way to try again where trying again can help. */
export function AdminProblemView({ problem, onRetry }: { problem: AdminProblem; onRetry?: () => void }) {
  const t = useT();
  return (
    <View className="p-margin">
      <Text className="text-[17px] leading-[24px] text-foreground">{t(problemText[problem])}</Text>
      {onRetry && problem !== "not_admin" && problem !== "ended" ? (
        <Pressable accessibilityRole="button" onPress={onRetry} className={`mt-inset ${main}`}>
          <Text className="text-[17px] font-bold text-primary-foreground">{t("netRetry")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
/** One line above figures that are still on the screen while a newer answer could not be fetched. */
export function AdminStale({ problem }: { problem: AdminProblem | null }) {
  const t = useT();
  if (!problem) return null;
  return <Text className="mb-item text-[15px] leading-[21px] text-destructive">{t(problemText[problem])}</Text>;
}

/**
 * Around every admin page: its contents exist only while the back office confirms the signed-in account as an admin.
 * Farmers, Facilitators and Ambassadors who are no admins get a plain sentence and none of the figures.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const { status, admin, unreached, ask } = useAdmin();
  if (status === "starting") return <View className="flex-1 bg-background" />;
  if (status === "out") {
    return (
      <View className="flex-1 bg-background p-margin">
        <Text className="text-[17px] leading-[24px] text-foreground">{t("aSignInFirst")}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.replace("/helper")} className={`mt-inset ${main}`}>
          <Text className="text-[17px] font-bold text-primary-foreground">{t("hSignIn")}</Text>
        </Pressable>
      </View>
    );
  }
  if (admin === true) return <>{children}</>;
  if (admin === false) return <View className="flex-1 bg-background"><AdminProblemView problem="not_admin" /></View>;
  return <View className="flex-1 bg-background">{unreached ? <AdminProblemView problem="offline" onRetry={ask} /> : <AdminSkeleton />}</View>;
}

/**
 * One answer from the admin service, held by the page that asked and dropped the moment the account is no admin
 * (sign-out, another person, the back office saying no). Asked when the page opens and when the admin refreshes.
 */
export function useAdminLoad<T>(load: () => Promise<T | Failed>, key: string) {
  const helper = useHelper();
  const ok = helper.status === "in" && helper.admin === true;
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState<AdminProblem | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  const run = useCallback(async () => {
    const mine = ++turn.current;
    setLoading(true);
    setProblem(null);
    const got = await loader.current();
    if (mine !== turn.current) return;
    setLoading(false);
    if (failed(got)) {
      setProblem(got.problem);
      if (got.problem === "not_admin" || got.problem === "ended") setData(null);
    } else setData(got);
  }, []);

  useEffect(() => {
    if (ok) void run();
    else {
      turn.current++;
      setData(null);
    }
  }, [ok, key, run]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await run();
    setRefreshing(false);
  }, [run]);

  return { data, setData, problem, loading, refreshing, onRefresh, reload: run };
}

/** A list read page by page, held by the page that asked. `key` names the filters: a change starts the list again. */
export function useAdminPages<T extends { id: string }>(fetchPage: (limit: number, offset: number) => Promise<Got<T> | Failed>, key: string) {
  const helper = useHelper();
  const ok = helper.status === "in" && helper.admin === true;
  const [page, setPage] = useState<Paged<T>>(emptyPage);
  const [busy, setBusy] = useState<"first" | "more" | null>("first");
  const [problem, setProblem] = useState<AdminProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0);
  const held = useRef<Paged<T>>(emptyPage<T>());
  const fetcher = useRef(fetchPage);
  fetcher.current = fetchPage;

  const load = useCallback(async (mode: "first" | "more") => {
    const mine = ++turn.current;
    setBusy(mode);
    setProblem(null);
    // The filters stay the same while paging; the next page starts after what was actually received.
    const from = mode === "more" ? held.current : emptyPage<T>();
    const got = await fetcher.current(PAGE, from.offset);
    if (mine !== turn.current) return;
    setBusy(null);
    if (failed(got)) return setProblem(got.problem);
    held.current = addPage(from, got);
    setPage(held.current);
  }, []);

  useEffect(() => {
    turn.current++;
    held.current = emptyPage<T>();
    setPage(held.current);
    if (ok) void load("first");
  }, [ok, key, load]);

  const more = useCallback(() => {
    if (turn.current && !busy && !problem && !held.current.done && held.current.rows.length) void load("more");
  }, [busy, problem, load]);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load("first");
    setRefreshing(false);
  }, [load]);

  return { page, busy, problem, refreshing, onRefresh, more, retry: () => load(held.current.rows.length ? "more" : "first") };
}

/** A row that leads somewhere: picture, name, an optional figure and a chevron. */
export function LinkRow({ icon, android, title, sub, value, onPress, testID, danger }: {
  icon?: SFSymbol; android?: AndroidSymbol; title: string; sub?: string; value?: string; onPress: () => void; testID?: string; danger?: boolean;
}) {
  const c = useThemeColors();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} className="min-h-[56px] flex-row items-center gap-item py-stack active:opacity-60">
      {icon ? <SymbolView {...symbolProps(icon, android ? { android } : {})} size={22} tintColor={c.foreground} /> : null}
      <View className="flex-1">
        <Text className="text-[17px] leading-[22px] text-foreground">{title}</Text>
        {sub ? <Text className={danger ? "text-[15px] leading-[21px] text-destructive" : "text-[15px] leading-[21px] text-muted-foreground"} style={{ fontVariant: ["tabular-nums"] }}>{sub}</Text> : null}
      </View>
      {value ? <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{value}</Text> : null}
      <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.mutedForeground} />
    </Pressable>
  );
}

/**
 * Under a list that is read page by page: the next page on its way, why it did not come, or the way to ask for it.
 * The button is there as well as the scrolling, because a list shorter than the screen cannot be scrolled to its end.
 */
export function MoreFooter({ busy, problem, more, onMore, onRetry }: { busy: boolean; problem: AdminProblem | null; more: boolean; onMore: () => void; onRetry: () => void }) {
  const t = useT();
  const c = useThemeColors();
  if (busy) return <ActivityIndicator style={{ marginTop: 16 }} color={c.mutedForeground} />;
  if (problem) return <AdminProblemView problem={problem} onRetry={onRetry} />;
  if (!more) return null;
  return (
    <Pressable testID="list-more" accessibilityRole="button" onPress={onMore} className="mt-inset min-h-[48px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70">
      <Text className="text-[17px] font-semibold text-foreground">{t("aMore")}</Text>
    </Pressable>
  );
}

export const Hairline = () => <View className="h-hairline bg-border" />;
export const SectionTitle = ({ children }: { children: string }) => <Text className="mb-stack mt-group text-[15px] font-semibold text-muted-foreground">{children}</Text>;

/** One of a few choices, as in the registration questions: the whole row is the target and the chosen one is marked. */
export function ChoiceRow({ label, chosen, onPress }: { label: string; chosen: boolean; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: chosen }} onPress={onPress} className="min-h-[48px] flex-row items-center gap-item active:opacity-60">
      <SymbolView {...symbolProps(chosen ? "checkmark.circle.fill" : "circle")} size={22} tintColor={chosen ? c.primary : c.mutedForeground} />
      <Text className="flex-1 text-[17px] leading-[22px] text-foreground">{label}</Text>
    </Pressable>
  );
}
