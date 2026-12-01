import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as MediaLibrary from "expo-media-library/legacy";
import * as SecureStore from "expo-secure-store";
import { PermissionsAndroid, Platform } from "react-native";

import { requestPushNotificationsPermission } from "./push-notifications";
import {
  getSpeechRecognitionLoadError,
  getSpeechRecognitionPackage,
  isExpoGo,
} from "./speech-recognition";

const FLOW_COMPLETE_KEY = "restaurant.initialPermissions.allPermissionsV8";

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

  await collect("Microphone", async () => {
    if (Platform.OS === "android" && isExpoGo()) {
      return { label: "Microphone", status: "notRequired" };
    }

    const speechRecognition = getSpeechRecognitionPackage();
    if (speechRecognition) {
      return permissionResult(
        "Microphone",
        await speechRecognition.ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync(),
      );
    }

    if (Platform.OS !== "android") {
      const loadError = getSpeechRecognitionLoadError();
      throw loadError instanceof Error
        ? loadError
        : new Error("The microphone permission module is unavailable.");
    }

    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      {
        title: "Allow microphone access",
        message: "Allow Green Spice to use the microphone for voice search.",
        buttonPositive: "Allow",
        buttonNegative: "Don't allow",
      },
    );
    return {
      label: "Microphone",
      status:
        result === PermissionsAndroid.RESULTS.GRANTED ? "granted" : "denied",
    };
  });

  await collect("Phone", async () => {
    if (Platform.OS !== "android" || isExpoGo()) {
      return { label: "Phone", status: "notRequired" };
    }

    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CALL_PHONE,
      {
        title: "Allow phone calls",
        message:
          "Allow Green Spice to place calls from phone numbers shown in the app.",
        buttonPositive: "Allow",
        buttonNegative: "Don't allow",
      },
    );
    return {
      label: "Phone",
      status:
        result === PermissionsAndroid.RESULTS.GRANTED ? "granted" : "denied",
    };
  });

  await collect("Photos and videos", async () => {
    if (isExpoGo()) {
      return { label: "Photos and videos", status: "notRequired" };
    }

    return permissionResult(
      "Photos and videos",
      await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"]),
    );
  });

  if (shouldContinue()) {
    await markInitialPermissionsComplete();
  }
  return results;
}
