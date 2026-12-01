import { NativeModules, Platform } from "react-native";

import { isExpoGo } from "./speech-recognition";

type SmsUserConsentModule =
  typeof import("@eabdullazyanov/react-native-sms-user-consent");

let stopSmsHandling: (() => void) | null = null;
let removeSmsErrorListener: (() => void) | null = null;
let pendingOtp = "";
const otpSubscribers = new Set<(otp: string) => void>();
let missingNativeModuleWarningShown = false;

function getSmsUserConsentModule(): SmsUserConsentModule | null {
  if (Platform.OS !== "android" || isExpoGo()) return null;
  if (!NativeModules.ReactNativeSmsUserConsent) {
    if (!missingNativeModuleWarningShown) {
      missingNativeModuleWarningShown = true;
      console.warn(
        "SMS OTP autofill is unavailable in this app build. Rebuild the Android app to include the native SMS User Consent module.",
      );
    }
    return null;
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("@eabdullazyanov/react-native-sms-user-consent") as SmsUserConsentModule;
}

export function startOtpAutofill(reset = false): boolean {
  const smsUserConsent = getSmsUserConsentModule();
  if (!smsUserConsent) return false;

  if (reset) stopOtpAutofill();
  if (pendingOtp || stopSmsHandling) return true;

  removeSmsErrorListener = smsUserConsent.addErrorListener((error) => {
    console.warn("SMS OTP consent was not completed.", error);
    stopOtpAutofill(false);
  });
  stopSmsHandling = smsUserConsent.startSmsHandling((event) => {
    const { sms } = event || {};
    if (!sms) return;

    const otp = smsUserConsent.retrieveVerificationCode(sms, 6);
    if (!otp) {
      console.warn("The consented SMS did not contain a six-digit OTP.");
      stopOtpAutofill(false);
      return;
    }

    pendingOtp = otp;
    otpSubscribers.forEach((subscriber) => subscriber(otp));
    stopOtpAutofill(false);
  });

  return true;
}

export function subscribeToOtpAutofill(
  subscriber: (otp: string) => void,
): () => void {
  otpSubscribers.add(subscriber);
  if (pendingOtp) subscriber(pendingOtp);
  return () => otpSubscribers.delete(subscriber);
}

export function stopOtpAutofill(clearPendingOtp = true): void {
  const stop = stopSmsHandling;
  const removeErrorListener = removeSmsErrorListener;
  stopSmsHandling = null;
  removeSmsErrorListener = null;

  stop?.();
  removeErrorListener?.();
  if (clearPendingOtp) pendingOtp = "";
}
