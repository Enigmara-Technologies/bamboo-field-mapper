import { useRouter } from "expo-router";
import { useEffect } from "react";

import { useToast } from "@/components/ui/Toast";
import { initAdminPush, onAlertTap, onLeftBehind } from "@/lib/field/adminPush";
import { checkAdmin, helperNow } from "@/lib/field/helperSession";
import { activeFarmer, getState } from "@/lib/field/store";
import { useT } from "@/lib/i18n";

/**
 * Mounted once for the whole app. It asks for nothing by itself. A tapped admin alert opens Admin statistics only
 * after the back office has confirmed again that the person signed in is an admin; otherwise the sign-in opens and
 * nothing about anyone is shown.
 */
export function AdminAlerts() {
  const t = useT();
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    initAdminPush();
    const offTap = onAlertTap(async () => {
      const admin = await checkAdmin();
      if (admin === "yes") return router.push("/admin");
      // Nobody on the phone yet: the start screen is the sign-in. Otherwise the email sign-in, with nothing private on it.
      if (activeFarmer(getState()) && getState().entered && helperNow().status !== "in") router.push("/helper");
    });
    const offLeft = onLeftBehind(() => toast.show({ message: t("aLeftBehind") }));
    return () => {
      offTap();
      offLeft();
    };
  }, [router, toast, t]);

  return null;
}
