import { useCallback, useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { useAppTheme } from "../hooks/useAppTheme";
import {
  isAuthDestination,
  type AuthDestination,
} from "../services/authRouting";
import {
  requestInitialPermissions,
} from "../services/initial-permissions";
import { authApi } from "../services/api/auth";
import { registerPushDeviceForUser } from "../services/push-notifications";

export default function InitialPermissionsScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const { destination, phone, branchId, isGuest } = useLocalSearchParams<{
    destination?: string;
    phone?: string;
    branchId?: string;
    isGuest?: string;
  }>();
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

  useEffect(() => {
    let isCurrent = true;
    const timeout = setTimeout(() => {
      void requestInitialPermissions()
        .then((permissionResults) => {
          if (!isCurrent) return;
          permissionResults
            .filter((result) => result.status === "error")
            .forEach((result) =>
              console.error(
                `Initial permission request failed: ${result.label}`,
                result.error,
              ),
            );

          return authApi.getAccessToken();
        })
        .then((accessToken) => {
          if (!isCurrent || !accessToken) return;
          return registerPushDeviceForUser(accessToken);
        })
        .catch((permissionError: unknown) => {
          if (!isCurrent) return;
          console.error(
            "Unable to complete notification permission setup or device registration.",
            permissionError,
          );
        })
        .finally(() => {
          if (!isCurrent) return;
          continueToDestination(
            isAuthDestination(destination) ? destination : undefined,
          );
        });
    }, 0);

    return () => {
      isCurrent = false;
      clearTimeout(timeout);
    };
  }, [continueToDestination, destination]);

  return (
    <View
      className="flex-1 items-center justify-center px-8"
      style={{ backgroundColor: theme.bg }}
    >
      <ActivityIndicator size="large" color={theme.primary} />
    </View>
  );
}
