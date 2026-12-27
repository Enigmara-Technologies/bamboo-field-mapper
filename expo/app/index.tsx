import { RoleHome } from "@/components/field/RoleHome";
import { StartScreen } from "@/components/field/StartScreen";
import { WalkScreen } from "@/components/field/WalkScreen";
import { opensOnWalk } from "@/lib/field/release";
import { activeFarmer, useField } from "@/lib/field/store";

/**
 * The app opens on the start screen. Once whoever holds the phone has said who they are, their role decides what
 * follows: farmers go straight to the walk screen, everyone else to a home screen with their own tools.
 */
export default function Home() {
  const field = useField();
  const me = activeFarmer(field);
  if (!field.ready || !field.entered || !me) return <StartScreen />;
  return opensOnWalk(me.role) ? <WalkScreen /> : <RoleHome />;
}
