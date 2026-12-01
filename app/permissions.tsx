import { useCallback, useEffect, useRef } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { useAppTheme } from "../hooks/useAppTheme";
import {
  isAuthDestination,
  type AuthDestination,
} from "../services/authRouting";
import {
  markInitialPermissionsComplete,
  requestInitialPermissions,
} from "../services/initial-permissions";
import { authApi } from "../services/api/auth";
import {
  registerPushDeviceForUser,
  showWelcomeNotification,
} from "../services/push-notifications";

export default function InitialPermissionsScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const { destination, phone, branchId, isGuest } = useLocalSearchParams<{
    destination?: string;
    phone?: string;
    branchId?: string;
    isGuest?: string;
  }>();
  const setupActive = useRef(false);
  const continueToDestination = useCallback(
    (nextDestination?: AuthDestination) => {
      if (!nextDestination) {
        router.replace({
          pathname: "/splash",
          params: {
            ...(phone ? { phone } : {}),
            ...(branchId ? { branchId } : {}),
            ...(isGuest === "true" ? { isGuest } : {}),
          },
        });
        return;
      }

      router.replace({
        pathname: nextDestination,
        params: {
          ...(phone ? { phone } : {}),
          ...(branchId ? { branchId } : {}),
          ...(isGuest === "true" ? { isGuest } : {}),
        },
      });
    },
    [branchId, isGuest, phone, router],
  );
  const continueWithoutWaiting = useCallback(() => {
    setupActive.current = false;
    void markInitialPermissionsComplete().catch((error: unknown) => {
      console.error("Unable to save the initial permission setup state.", error);
    });
    continueToDestination(
      isAuthDestination(destination) ? destination : undefined,
    );
  }, [continueToDestination, destination]);

  useEffect(() => {
    let isCurrent = true;
    setupActive.current = true;
    const timeout = setTimeout(() => {
      void requestInitialPermissions(() => setupActive.current)
        .then((permissionResults) => {
          if (!isCurrent || !setupActive.current) return;
          permissionResults
            .filter((result) => result.status === "error")
            .forEach((result) =>
              console.error(
                `Initial permission request failed: ${result.label}`,
                result.error,
              ),
            );

          void showWelcomeNotification().catch((error: unknown) => {
            console.error("Unable to show the welcome notification.", error);
          });

          void authApi
            .getAccessToken()
            .then((accessToken) => {
              if (!accessToken) return;
              return registerPushDeviceForUser(accessToken);
            })
            .catch((error: unknown) => {
              console.error(
                "Unable to register this device for push notifications.",
                error,
              );
            });
        })
        .catch((permissionError: unknown) => {
          if (!isCurrent || !setupActive.current) return;
          console.error(
            "Unable to complete notification permission setup or device registration.",
            permissionError,
          );
        })
        .finally(() => {
          if (!isCurrent || !setupActive.current) return;
          continueToDestination(
            isAuthDestination(destination) ? destination : undefined,
          );
        });
    }, 0);

    return () => {
      isCurrent = false;
      setupActive.current = false;
      clearTimeout(timeout);
    };
  }, [continueToDestination, destination]);

  return (
    <View
      className="flex-1 items-center justify-center px-8"
      style={{ backgroundColor: theme.bg }}
    >
      <ActivityIndicator size="large" color={theme.primary} />
      <Text
        className="mt-5 text-center text-base font-semibold"
        style={{ color: theme.text }}
      >
        Getting the app ready
      </Text>
      <Text
        className="mt-2 text-center text-sm"
        style={{ color: theme.muted }}
      >
        Permission requests may take a moment. You can continue if this screen
        gets stuck.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={continueWithoutWaiting}
        className="mt-6 rounded-xl px-6 py-3"
        style={{ backgroundColor: theme.primary }}
      >
        <Text
          className="font-semibold"
          style={{ color: theme.primaryForeground }}
        >
          Continue to app
        </Text>
      </Pressable>
    </View>
  );
}
