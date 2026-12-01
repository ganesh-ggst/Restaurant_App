import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { AndroidImportance } from "expo-notifications";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import {
  registerPushDevice,
  unregisterPushDevice as unregisterDevice,
  updatePushDeviceOffers,
  type PushDeviceRegistration,
} from "./api/push-notifications";
import { isExpoGo } from "./speech-recognition";

const DEVICE_ID_KEY = "restaurant.pushNotifications.deviceId";
const EXPO_PUSH_TOKEN_KEY = "restaurant.pushNotifications.expoPushToken";
const OFFERS_ENABLED_KEY = "restaurant.pushNotifications.offersEnabled";
const REGISTRATION_KEY = "restaurant.pushNotifications.registration";

let registrationRequest: Promise<PushDeviceRegistration | null> | null = null;
let welcomeNotificationRequest: Promise<void> | null = null;
let welcomeNotificationShown = false;

export interface PushNotificationSettings {
  offersEnabled: boolean;
  registration: PushDeviceRegistration | null;
}

export interface PushPermissionResult {
  label: string;
  status: "granted" | "denied" | "notRequired" | "error";
  error?: string;
}

export function isPushNotificationsSupported(): boolean {
  return Platform.OS !== "web" && !isExpoGo();
}

function createDeviceId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

async function getDeviceId(): Promise<string> {
  let deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = createDeviceId();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

async function getExpoPushToken(): Promise<string> {
  const storedToken = await SecureStore.getItemAsync(EXPO_PUSH_TOKEN_KEY);
  if (storedToken) return storedToken;

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    throw new Error("The Expo project ID is missing from the app configuration.");
  }

  const token = (
    await Notifications.getExpoPushTokenAsync({ projectId })
  ).data;
  await SecureStore.setItemAsync(EXPO_PUSH_TOKEN_KEY, token);
  return token;
}

export async function requestPushNotificationsPermission(): Promise<PushPermissionResult> {
  const label = "Notifications";
  if (Platform.OS === "web") return { label, status: "notRequired" };
  if (isExpoGo()) return { label, status: "notRequired" };

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "General",
      importance: AndroidImportance.DEFAULT,
    });
  }

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    permission = await Notifications.requestPermissionsAsync();
  }

  if (!permission.granted) return { label, status: "denied" };
  return { label, status: "granted" };
}

export async function showWelcomeNotification(): Promise<void> {
  if (!isPushNotificationsSupported() || welcomeNotificationShown) return;
  if (welcomeNotificationRequest) return welcomeNotificationRequest;

  welcomeNotificationRequest = (async () => {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Welcome back to Green Spice!",
        body: "Discover today's offers and stay up to date with your orders.",
        data: { type: "welcome" },
      },
      trigger: null,
    });
    welcomeNotificationShown = true;
  })();

  try {
    await welcomeNotificationRequest;
  } finally {
    welcomeNotificationRequest = null;
  }
}

export async function registerPushDeviceForUser(
  accessToken: string,
): Promise<PushDeviceRegistration | null> {
  if (!isPushNotificationsSupported()) return null;
  if (registrationRequest) return registrationRequest;

  registrationRequest = (async () => {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return null;

    const deviceId = await getDeviceId();
    const expoPushToken = await getExpoPushToken();
    const offersEnabled =
      (await AsyncStorage.getItem(OFFERS_ENABLED_KEY)) === "true";
    const registration = await registerPushDevice(accessToken, {
      deviceId,
      expoPushToken,
      platform: Platform.OS,
      deviceName: Platform.OS === "android" ? "Android device" : "iOS device",
      offersEnabled,
    });

    await AsyncStorage.multiSet([
      [OFFERS_ENABLED_KEY, String(registration.offersEnabled)],
      [REGISTRATION_KEY, JSON.stringify(registration)],
    ]);
    return registration;
  })();

  try {
    return await registrationRequest;
  } finally {
    registrationRequest = null;
  }
}

export async function getPushNotificationSettings(): Promise<PushNotificationSettings> {
  const [offersEnabled, registrationJson] = await Promise.all([
    AsyncStorage.getItem(OFFERS_ENABLED_KEY),
    AsyncStorage.getItem(REGISTRATION_KEY),
  ]);
  let registration: PushDeviceRegistration | null = null;

  if (registrationJson) {
    try {
      registration = JSON.parse(registrationJson) as PushDeviceRegistration;
    } catch (error) {
      console.warn("Unable to read the saved push device registration.", error);
      await AsyncStorage.removeItem(REGISTRATION_KEY);
    }
  }

  return { offersEnabled: offersEnabled === "true", registration };
}

export async function setPushOffersEnabled(
  accessToken: string,
  offersEnabled: boolean,
): Promise<PushDeviceRegistration> {
  if (!isPushNotificationsSupported()) {
    throw new Error("Offer push preferences require an installed app build.");
  }

  const [permission, savedRegistration] = await Promise.all([
    Notifications.getPermissionsAsync(),
    AsyncStorage.getItem(REGISTRATION_KEY),
  ]);
  if (!permission.granted) {
    throw new Error("Enable notifications on this device to change offer preferences.");
  }
  if (!savedRegistration) {
    const registration = await registerPushDeviceForUser(accessToken);
    if (!registration) {
      throw new Error("This device is not registered for push notifications.");
    }
  }

  const deviceId = await getDeviceId();
  const registration = await updatePushDeviceOffers(
    accessToken,
    deviceId,
    offersEnabled,
  );
  await AsyncStorage.multiSet([
    [OFFERS_ENABLED_KEY, String(registration.offersEnabled)],
    [REGISTRATION_KEY, JSON.stringify(registration)],
  ]);
  return registration;
}

export async function unregisterPushDeviceForUser(
  accessToken: string,
): Promise<void> {
  const deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!deviceId) return;

  await unregisterDevice(accessToken, deviceId);
  await AsyncStorage.removeItem(REGISTRATION_KEY);
}
