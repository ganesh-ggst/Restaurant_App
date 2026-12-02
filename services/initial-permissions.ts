import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { requestPushNotificationsPermission } from "./push-notifications";

const FLOW_COMPLETE_KEY = "restaurant.initialPermissions.allPermissionsV10";

export interface InitialPermissionResult {
  label: string;
  status: "granted" | "denied" | "notRequired" | "error";
  error?: string;
}

type PermissionStatus = { granted: boolean };

function permissionResult(
  label: string,
  result: PermissionStatus,
): InitialPermissionResult {
  return { label, status: result.granted ? "granted" : "denied" };
}

export async function hasCompletedInitialPermissions(): Promise<boolean> {
  if (Platform.OS === "web") return true;
  return (await SecureStore.getItemAsync(FLOW_COMPLETE_KEY)) === "true";
}

export async function markInitialPermissionsComplete(): Promise<void> {
  if (Platform.OS === "web") return;
  await SecureStore.setItemAsync(FLOW_COMPLETE_KEY, "true");
}

export async function requestInitialPermissions(
  shouldContinue: () => boolean = () => true,
): Promise<InitialPermissionResult[]> {
  if (Platform.OS === "web") return [];

  const results: InitialPermissionResult[] = [];
  const collect = async (
    label: string,
    request: () => Promise<InitialPermissionResult>,
  ): Promise<void> => {
    if (!shouldContinue()) return;

    try {
      results.push(await request());
    } catch (error) {
      results.push({
        label,
        status: "error",
        error:
          error instanceof Error
            ? error.message
            : "Unable to check or request this permission.",
      });
    }
  };

  await collect("Notifications", async () =>
    requestPushNotificationsPermission(),
  );

  await collect("Camera", async () =>
    permissionResult("Camera", await ImagePicker.requestCameraPermissionsAsync()),
  );

  await collect("Location", async () =>
    permissionResult(
      "Location",
      await Location.requestForegroundPermissionsAsync(),
    ),
  );

  if (shouldContinue()) {
    await markInitialPermissionsComplete();
  }
  return results;
}
