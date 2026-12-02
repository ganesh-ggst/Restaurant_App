import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import {
  registerPushDevice,
  unregisterPushDevice as unregisterDevice,
  type PushDeviceRegistration,
} from "./api/push-notifications";
import { isExpoGo } from "./speech-recognition";

const DEVICE_ID_KEY = "restaurant.pushNotifications.deviceId";
const EXPO_PUSH_TOKEN_KEY = "restaurant.pushNotifications.expoPushToken";
const REGISTRATION_KEY = "restaurant.pushNotifications.registration";
const WELCOME_NOTIFICATION_SHOWN_KEY =
  "restaurant.pushNotifications.welcomeShown";

let registrationRequest: Promise<PushDeviceRegistration | null> | null = null;
let welcomeNotificationRequest: Promise<void> | null = null;
let welcomeNotificationShown = false;

export interface PushPermissionResult {
  label: string;
  status: "granted" | "denied" | "notRequired" | "error";
  error?: string;
}

function isRemotePushSupported(): boolean {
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

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    permission = await Notifications.requestPermissionsAsync();
  }

  if (!permission.granted) return { label, status: "denied" };
  return { label, status: "granted" };
}

export async function sendLoginWelcomeNotification(): Promise<void> {
  if (Platform.OS === "web") return;

  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Welcome to Green Spice!",
      body: "You're signed in. Explore today's menu, offers, and updates.",
      data: { type: "welcome" },
    },
    trigger: null,
  });
}

export async function showWelcomeNotification(): Promise<void> {
  if (Platform.OS === "web" || welcomeNotificationShown) return;
  if (welcomeNotificationRequest) return welcomeNotificationRequest;

  welcomeNotificationRequest = (async () => {
    if ((await AsyncStorage.getItem(WELCOME_NOTIFICATION_SHOWN_KEY)) === "true") {
      welcomeNotificationShown = true;
      return;
    }

    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Welcome to Green Spice!",
        body: "Discover today's offers and stay up to date with your orders.",
        data: { type: "welcome" },
      },
      trigger: null,
    });
    await AsyncStorage.setItem(WELCOME_NOTIFICATION_SHOWN_KEY, "true");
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
  if (!isRemotePushSupported()) {
    if (Platform.OS !== "web") {
      console.info(
        "[Push notifications] Remote device registration is unavailable in Expo Go.",
      );
    }
    return null;
  }
  if (registrationRequest) return registrationRequest;

  registrationRequest = (async () => {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      console.info(
        "[Push notifications] Device registration skipped because notification permission is not granted.",
      );
      return null;
    }

    const deviceId = await getDeviceId();
    console.info("[Push notifications] Device ID prepared.", { deviceId });
    console.info("[Push notifications] Requesting an Expo push token.");
    const expoPushToken = await getExpoPushToken();
    console.info("[Push notifications] Expo push token acquired.");
    const registration = await registerPushDevice(accessToken, {
      deviceId,
      expoPushToken,
      platform: Platform.OS,
      deviceName: Platform.OS === "android" ? "Android device" : "iOS device",
      offersEnabled: true,
    });

    await AsyncStorage.setItem(REGISTRATION_KEY, JSON.stringify(registration));
    return registration;
  })();

  try {
    return await registrationRequest;
  } finally {
    registrationRequest = null;
  }
}

export async function unregisterPushDeviceForUser(
  accessToken: string,
): Promise<void> {
  const deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!deviceId) return;

  await unregisterDevice(accessToken, deviceId);
  await AsyncStorage.removeItem(REGISTRATION_KEY);
}
