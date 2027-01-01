// Gesture handler must load before navigation modules (Expo Router requirement).
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "../global.css";
import Constants from "expo-constants";
import { Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colorScheme } from "nativewind";
import { useEffect, useLayoutEffect } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { LovablePreviewErrorReporter } from "../components/lovable-preview-error-reporter";
import { isEmbeddedWeb, LovablePreviewSafeArea } from "../components/lovable-preview-safe-area";
import { LovablePreviewTextSelection } from "../components/lovable-preview-text-selection";
import { LovableSimulatorGuard } from "../components/lovable-simulator-guard";
import { platformStackOptions } from "../components/native/stackOptions";
import { OSBridge } from "../components/os/OSBridge";
import { ExpandHost } from "../components/ui/ExpandCard";
import { ReduceMotionSync, useEntranceReady } from "../lib/motion";
import { navigationThemes, useAppColorScheme } from "../lib/theme";
import { AdminAlerts } from "../components/field/AdminAlerts";
import { SyncPanel } from "../components/field/SyncPanel";
import { TermsGate } from "../components/field/TermsGate";
import { UpdateNotice } from "../components/field/UpdateNotice";
import { ToastHost } from "../components/ui/Toast";
import { initHelper } from "../lib/field/helperSession";
import { initStore } from "../lib/field/store";
import { startAutoSync } from "../lib/field/sync";
import { palette } from "../lib/theme";

// Only Quick view has a document; the phone's type check has no DOM types.
declare const document: {
  documentElement: { classList: { toggle(token: string, force?: boolean): void } };
};

const userInterfaceStyle = Constants.expoConfig?.userInterfaceStyle ?? "light";

// A screen opened directly by a reload gets the home screen under it, so back works.
// Resolved from existing routes: an anchor naming a missing route throws on launch.
const homeRoutes =
  __DEV__ && isEmbeddedWeb
    ? require.context("./", true, /^\.\/(?:(?:\([^/]+\)\/)?index|\([^/]+\)\/_layout)\.[jt]sx?$/)
    : null;

/** Returns the route name of the app's home screen, or undefined when there is no single one. */
function findHomeRoute(routeFiles: string[]): string | undefined {
  const groups = routeFiles
    .filter((file) => /\/index\.[jt]sx?$/.test(file))
    .map((file) => /^\.\/(\([^/]+\))\//.exec(file)?.[1]);
  if (groups.includes(undefined)) return "index";
  if (groups.length !== 1) return undefined;
  // A group without its own _layout names its home route "(group)/index".
  const group = groups[0];
  // Expo Router splits an array group such as "(home,search)" into routes named per member.
  if (group?.includes(",")) return undefined;
  return routeFiles.some((file) => file.startsWith(`./${group}/_layout.`)) ? group : `${group}/index`;
}

export const unstable_settings = {
  get anchor() {
    return homeRoutes ? findHomeRoute(homeRoutes.keys()) : undefined;
  },
};

export default function RootLayout() {
  const scheme = useAppColorScheme();
  const entranceReady = useEntranceReady();

  useLayoutEffect(() => {
    // Native applies app.json's userInterfaceStyle itself; on web nothing reads it, so seed NativeWind's store.
    if (Platform.OS !== "web") return;
    colorScheme.set(userInterfaceStyle === "automatic" ? "system" : userInterfaceStyle);
  }, []);

  useLayoutEffect(() => {
    // NativeWind's web store follows the OS while unpinned but only toggles <html>'s `dark` class from set().
    if (Platform.OS !== "web") return;
    document.documentElement.classList.toggle("dark", scheme === "dark");
  }, [scheme]);

  useEffect(() => {
    // Read what is saved on the phone, then start sending whatever is still waiting.
    initStore().then(startAutoSync);
    // An earlier helper sign-in is looked up in the phone's protected storage.
    initHelper();
  }, []);

  // A few milliseconds on Android and web, while storage answers which screens have had their entrance.
  if (!entranceReady) return null;

  return (
    // Native gesture components need this root, and Expo Router does not provide it.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LovablePreviewErrorReporter>
          <LovablePreviewSafeArea>
            <LovableSimulatorGuard>
              <ThemeProvider value={navigationThemes[scheme]}>
                <LovablePreviewTextSelection />
                <ReduceMotionSync />
                <OSBridge />
                <StatusBar style="auto" />
                <ExpandHost>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      ...platformStackOptions,
                      headerShadowVisible: false,
                      headerBackButtonDisplayMode: "minimal",
                      headerStyle: Platform.OS === "web" ? { backgroundColor: palette[scheme].background } : undefined,
                      contentStyle: { backgroundColor: palette[scheme].background },
                    }}
                  >
                    <Stack.Screen name="index" />
                    <Stack.Screen name="walk" />
                    <Stack.Screen name="saved" options={{ headerShown: true }} />
                    <Stack.Screen name="settings" options={{ headerShown: true }} />
                    <Stack.Screen name="offline-map" options={{ headerShown: true }} />
                    <Stack.Screen name="areas" options={{ headerShown: true }} />
                    <Stack.Screen name="area" />
                    <Stack.Screen name="network" options={{ headerShown: true }} />
                    <Stack.Screen name="helper" options={{ headerShown: true }} />
                    <Stack.Screen name="helper-people" options={{ headerShown: true }} />
                    <Stack.Screen name="helper-incentives" options={{ headerShown: true }} />
                    <Stack.Screen name="helper-facilitators" options={{ headerShown: true }} />
                    <Stack.Screen name="badge" options={{ headerShown: true }} />
                    <Stack.Screen name="vault" options={{ headerShown: true }} />
                    <Stack.Screen name="admin" options={{ headerShown: true }} />
                    <Stack.Screen name="admin-team" options={{ headerShown: true }} />
                    <Stack.Screen name="admin-farmers" options={{ headerShown: true }} />
                    <Stack.Screen name="admin-farmer" options={{ headerShown: true }} />
                    <Stack.Screen name="admin-members" options={{ headerShown: true }} />
                    <Stack.Screen name="admin-activity" options={{ headerShown: true }} />
                    <Stack.Screen name="admin-alerts" options={{ headerShown: true }} />
                  </Stack>
                </ExpandHost>
                <AdminAlerts />
                <SyncPanel />
                <UpdateNotice />
                <TermsGate />
                <ToastHost />
              </ThemeProvider>
            </LovableSimulatorGuard>
          </LovablePreviewSafeArea>
        </LovablePreviewErrorReporter>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
