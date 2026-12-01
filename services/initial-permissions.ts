import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { requestPushNotificationsPermission } from "./push-notifications";

const FLOW_COMPLETE_KEY = "restaurant.initialPermissions.notificationsV2";

export interface InitialPermissionResult {
  label: string;
  status: "granted" | "denied" | "notRequired" | "error";
  error?: string;
}

export async function hasCompletedInitialPermissions(): Promise<boolean> {
  if (Platform.OS === "web") return true;
  return (await SecureStore.getItemAsync(FLOW_COMPLETE_KEY)) === "true";
}

export async function requestInitialPermissions(): Promise<
  InitialPermissionResult[]
> {
  if (Platform.OS === "web") return [];

  let result: InitialPermissionResult;
  try {
    result = await requestPushNotificationsPermission();
  } catch (error) {
    result = {
      label: "Notifications",
      status: "error",
      error:
        error instanceof Error
          ? error.message
          : "Unable to check or request notification permission.",
    };
  }
  await SecureStore.setItemAsync(FLOW_COMPLETE_KEY, "true");
  return [result];
}
