import { Redirect, useRouter } from "expo-router";

import { WalkScreen } from "@/components/field/WalkScreen";
import { needsHelper } from "@/lib/field/network";
import { mayRecordLand } from "@/lib/field/release";
import { activeFarmer, useField } from "@/lib/field/store";

/** Where land is recorded, reached from the main menu. */
export default function Walk() {
  const router = useRouter();
  const field = useField();
  // Nobody records land before saying who they are, and a farmer first says who helped them sign up.
  const me = activeFarmer(field);
  if (!field.ready || !field.entered || !me || !mayRecordLand(me.role) || needsHelper(me, field.helpers)) return <Redirect href="/" />;
  return <WalkScreen onHome={() => (router.canDismiss() ? router.dismissAll() : router.replace("/"))} />;
}
