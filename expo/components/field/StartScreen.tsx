import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FarmerSheet } from "@/components/field/FarmerSheet";
import { Register } from "@/components/field/Register";
import { TeamRegister } from "@/components/field/TeamRegister";
import { TeamSignIn } from "@/components/field/TeamSignIn";
import { Text } from "@/components/ui/Text";
import { activeFarmer, confirmStillMe, signOut, updateSettings, useField } from "@/lib/field/store";
import { inviteFromScan } from "@/lib/field/invite";
import { teamTokenFromScan } from "@/lib/field/team";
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
 * the person who was signed in continues with one tap; anyone else joins with an invite code or signs in with their BST ID.
 * There are only these two ways in. An invite code leads to the right sign-up by itself: a farmer's or tribe member's
 * for a Facilitator's or Ambassador's 6 characters, a Facilitator's or Ambassador's for BST's own invitation.
 */
export function StartScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const field = useField();
  const farmer = activeFarmer(field);
  const [sheet, setSheet] = useState(false);
  const router = useRouter();
  const [joining, setJoining] = useState(false);
  const [teamSignIn, setTeamSignIn] = useState(false);
  // BST's own invitation for a Facilitator or Ambassador, from a link, a paste or a scan.
  const [team, setTeam] = useState<string | null>(null);
  // The app was opened from an invite link: the code is already filled in.
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const linked = typeof invite === "string" ? inviteFromScan(invite) : null;
  const linkedTeam = typeof invite === "string" && !linked ? teamTokenFromScan(invite) : null;
  const [code, setCode] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!field.ready || (!linked && !linkedTeam)) return;
    if (linked) {
      setCode(linked);
      setJoining(true);
    } else if (linkedTeam) setTeam(linkedTeam);
    // The link is used once: the next person on this phone starts with an empty start screen.
    router.setParams({ invite: undefined });
  }, [linked, linkedTeam, field.ready, router]);

  return (
    <View className={`flex-1 ${ground}`}>
      <Image source={picture} contentFit="cover" contentPosition="bottom" style={{ flex: 1 }} accessibilityLabel="BST Field App, Bamboo Synergy Technologies" />
      <View className="px-margin pt-inset" style={{ paddingBottom: insets.bottom + 16 }}>
        {!field.ready ? (
          <View className="min-h-[64px]" />
        ) : farmer ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => confirmStillMe()} className={mainButton}>
              <Text numberOfLines={2} className={mainLabel}>{t("startContinue").replace("{name}", farmer.name || groupFarmerId(farmer.id))}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => signOut()}
              className="mt-item min-h-[56px] items-center justify-center rounded-control bg-white/15 px-4 active:opacity-70"
            >
              <Text className="text-[17px] font-semibold text-white">{t("startNotMe")}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable accessibilityRole="button" onPress={() => setJoining(true)} className={mainButton}>
              <Text className={mainLabel}>{t("startInvite")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setSheet(true)} className="mt-item min-h-[56px] items-center justify-center rounded-control bg-white/15 px-4 active:opacity-70">
              <Text className="text-[17px] font-semibold text-white">{t("startHaveId")}</Text>
            </Pressable>
          </>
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
                  updateSettings({ language: l.code, languageChosen: true });
                }}
                className={on ? "min-h-[44px] min-w-[96px] items-center justify-center rounded-control bg-white/15 px-inset" : "min-h-[44px] min-w-[96px] items-center justify-center rounded-control px-inset active:bg-white/10"}
              >
                <Text className={on ? "text-[15px] font-bold text-white" : "text-[15px] font-semibold text-white/70"}>{l.name}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Register
        open={joining}
        onClose={() => {
          setJoining(false);
          setCode(undefined);
        }}
        initialCode={code}
        onTeam={(token) => {
          setJoining(false);
          setCode(undefined);
          setTeam(token);
        }}
      />
      <TeamRegister open={team != null} token={team} onClose={() => setTeam(null)} onBadge={() => router.push("/badge")} />
      <TeamSignIn open={teamSignIn} onClose={() => setTeamSignIn(false)} />
      <FarmerSheet
        open={sheet}
        onClose={() => setSheet(false)}
        onEmail={() => {
          setSheet(false);
          setTeamSignIn(true);
        }}
      />
    </View>
  );
}
