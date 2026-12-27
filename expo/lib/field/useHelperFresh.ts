import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

import { helperNow, loadDashboard, useHelper } from "./helperSession";

/** While a helper page is open, its figures are asked for again this often. */
export const HELPER_POLL_MS = 20000;

/**
 * The signed-in helper's figures, kept fresh by themselves: asked for when the page opens, when the app comes back
 * to the front and every few seconds while the page is shown, so a farmer's new clumps show without a tap.
 */
export function useHelperFresh() {
  const helper = useHelper();
  const [refreshing, setRefreshing] = useState(false);
  const signedIn = helper.status === "in";

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return;
      const look = () => {
        // Two pages opening one after the other ask once.
        if (Date.now() - helperNow().loadedAt > 3000) void loadDashboard();
      };
      look();
      const timer = setInterval(look, HELPER_POLL_MS);
      const sub = AppState.addEventListener("change", (s) => {
        if (s === "active") look();
      });
      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, [signedIn]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadDashboard();
    setRefreshing(false);
  }, []);

  return { ...helper, refreshing, onRefresh };
}
