import { Redirect, useRouter } from "expo-router";

import { WalkScreen } from "@/components/field/WalkScreen";
import { mayRecordLand } from "@/lib/field/release";
import { activeFarmer, useField } from "@/lib/field/store";

/** The walk screen for people who do not open on it: reached from their home screen. */
export default function Walk() {
  const router = useRouter();
  const field = useField();
  // Nobody records land before saying who they are.
  const me = activeFarmer(field);
  if (!field.ready || !field.entered || !me || !mayRecordLand(me.role)) return <Redirect href="/" />;
  return <WalkScreen onHome={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;
}
