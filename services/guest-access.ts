import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const GUEST_SKIP_USED_KEY = "green-spice.guest-skip-used.v1";

export async function hasUsedGuestSkip(): Promise<boolean> {
  const value =
    Platform.OS === "web"
      ? await AsyncStorage.getItem(GUEST_SKIP_USED_KEY)
      : await SecureStore.getItemAsync(GUEST_SKIP_USED_KEY);
  return value === "true";
}

export async function markGuestSkipUsed(): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.setItem(GUEST_SKIP_USED_KEY, "true");
    return;
  }
  await SecureStore.setItemAsync(GUEST_SKIP_USED_KEY, "true");
}
