import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";

import { RoleHome } from "@/components/field/RoleHome";
import { StartScreen } from "@/components/field/StartScreen";
import { activeFarmer, useField } from "@/lib/field/store";

/**
 * The app opens on the start screen. Once whoever holds the phone has said who they are, they land on the main menu,
 * which holds what their role at BST may do. Every other page is reached from it and leads back to it.
 */
export default function Home() {
  const field = useField();
  const me = activeFarmer(field);
  const router = useRouter();
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const inside = field.ready && field.entered && !!me;
  useEffect(() => {
    // An invite link opened while someone is signed in is not kept for the next person on this phone.
    if (inside && invite) router.setParams({ invite: undefined });
  }, [inside, invite, router]);
  if (!inside) return <StartScreen />;
  return <RoleHome />;
}
