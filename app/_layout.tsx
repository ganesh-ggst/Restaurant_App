import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useColorScheme } from "nativewind";
import { useEffect, useState } from "react";
import { Alert, AppState, Platform } from "react-native";
import "../global.css";
import {
  subscribeToAuthSessionChanges,
  subscribeToInvalidAuthSession,
  authApi,
} from "../services/api/auth";
import { useAppTheme } from "../hooks/useAppTheme";
import { startRealtimeUpdates } from "../services/realtime";
import { loadThemePreference } from "../services/theme-preference";
import {
  registerPushDeviceForUser,
  showWelcomeNotification,
} from "../services/push-notifications";
import { isExpoGo } from "../services/speech-recognition";

type NotificationsModule = typeof import("expo-notifications");

function getNotificationsModule(): NotificationsModule | null {
  if (Platform.OS === "web") return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-notifications") as NotificationsModule;
}

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const theme = useAppTheme();
  const router = useRouter();
  const { setColorScheme } = useColorScheme();
  const [themeRestored, setThemeRestored] = useState(false);

  useEffect(() => startRealtimeUpdates(), []);
  useEffect(() => {
    let active = true;
    const registerDevice = async () => {
      try {
        const accessToken = await authApi.getAccessToken();
        if (!active || !accessToken) return;

        await registerPushDeviceForUser(accessToken);
      } catch (error) {
        console.error("Unable to register this device for push notifications.", error);
      }
    };

    void registerDevice();
    const unsubscribe = subscribeToAuthSessionChanges(() => {
      void registerDevice();
    });
    const appStateSubscription = AppState.addEventListener(
      "change",
      (nextState) => {
        if (nextState === "active") void registerDevice();
      },
    );

    return () => {
      active = false;
      unsubscribe();
      appStateSubscription.remove();
    };
  }, []);

  useEffect(() => {
    const notifications = getNotificationsModule();
    if (!notifications || isExpoGo()) return;

    notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  }, []);

  useEffect(() => {
    void showWelcomeNotification().catch((error: unknown) => {
      console.error("Unable to show the first-launch welcome notification.", error);
    });
  }, []);

  useEffect(
    () =>
      subscribeToInvalidAuthSession(() => {
        router.replace("/(auth)/login");
      }),
    [router],
  );

  useEffect(() => {
    let isActive = true;

    const restoreTheme = async () => {
      try {
        const preference = await loadThemePreference();
        if (isActive) setColorScheme(preference);
      } catch (error) {
        console.error("Unable to restore the saved theme preference.", error);
        if (isActive) {
          setColorScheme("system");
          Alert.alert(
            "Theme Could Not Be Restored",
            "The saved theme preference could not be loaded. The app will use your system theme for now.",
          );
        }
      } finally {
        if (isActive) {
          setThemeRestored(true);
        }
      }
    };

    void restoreTheme();

    return () => {
      isActive = false;
    };
  }, [setColorScheme]);

  if (!themeRestored) return null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: theme.bg,
        },
      }}
    >
      <Stack.Screen name="splash" options={{ animation: "fade" }} />
      <Stack.Screen name="permissions" options={{ animation: "fade" }} />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(home)" />
    </Stack>
  );
}
