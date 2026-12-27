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
  if (!field.ready || !field.entered || !me) return <StartScreen />;
  return <RoleHome />;
}
