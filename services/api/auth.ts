import axios, { isAxiosError } from "axios";
import { runApiRequest } from "./request-dedupe";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { clearAccountPersistentCache } from "./persistent-cache";
import {
  registerPushDeviceForUser,
  sendLoginWelcomeNotification,
  unregisterPushDeviceForUser,
} from "../push-notifications";
import { getFriendlyErrorMessage } from "../../utils/friendly-error";

export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  role: string;
  managerType?: string | null;
  avatarUrl: string;
  isProfileCompleted: boolean;
  isActive: boolean;
}

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

interface OtpData {
  otpExpiresInSeconds: number;
  resendAvailableInSeconds: number;
  user: AuthUser;
  signupToken?: string;
  devOtp?: string;
}

export interface VerifyOtpData {
  user: AuthUser;
  signupToken?: string;
  accessToken?: string;
}

export interface CompleteProfileData {
  user: AuthUser;
  accessToken: string;
}

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 15_000;
const SIGNUP_TOKEN_KEY = "restaurant.signupToken";
const ACCESS_TOKEN_KEY = "restaurant.accessToken";
const CACHE_USER_ID_KEY = "restaurant.cacheUserId";
const LAST_LOGIN_PHONE_KEY = "restaurant.lastLoginPhone";
const LOGIN_PHONES_KEY = "restaurant.loginPhones";
const authSessionListeners = new Set<() => void>();
const invalidAuthSessionListeners = new Set<() => void>();

export function subscribeToAuthSessionChanges(listener: () => void): () => void {
  authSessionListeners.add(listener);
  return () => authSessionListeners.delete(listener);
}

export function subscribeToInvalidAuthSession(
  listener: () => void,
): () => void {
  invalidAuthSessionListeners.add(listener);
  return () => invalidAuthSessionListeners.delete(listener);
}

export function notifyInvalidAuthSession(): void {
  invalidAuthSessionListeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.warn("Unable to respond to the invalid login session.", error);
    }
  });
}

function notifyAuthSessionChanged(): void {
  authSessionListeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.warn("Unable to apply the updated authentication session.", error);
    }
  });
}

function registerPushDeviceAfterLogin(accessToken: string): void {
  console.info(
    "[Push notifications] Login completed; starting device registration.",
  );
  void registerPushDeviceForUser(accessToken).catch((error: unknown) => {
    console.error("Unable to register this device for push notifications.", error);
  });
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const nationalNumber =
    digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;

  if (!/^\d{10}$/.test(nationalNumber)) {
    throw new Error("Please enter a valid 10-digit mobile number.");
  }

  return nationalNumber;
}

async function getSavedLoginPhones(): Promise<string[]> {
  const storedPhones = await getStoredToken(LOGIN_PHONES_KEY);
  if (storedPhones) {
    try {
      const parsedPhones: unknown = JSON.parse(storedPhones);
      if (!Array.isArray(parsedPhones)) {
        throw new Error("Saved login numbers are not a list.");
      }

      const normalizedPhones = parsedPhones.flatMap((phone: unknown) => {
        if (typeof phone !== "string") return [];
        try {
          return [normalizePhone(phone)];
        } catch {
          return [];
        }
      });
      return [...new Set(normalizedPhones)];
    } catch (error) {
      console.warn("Unable to read saved login numbers on this device.", error);
    }
  }

  const legacyPhone = await getStoredToken(LAST_LOGIN_PHONE_KEY);
  if (!legacyPhone) return [];

  try {
    return [normalizePhone(legacyPhone)];
  } catch (error) {
    console.warn("Unable to read the previous login number on this device.", error);
    return [];
  }
}

async function saveLastLoginPhone(phone: string): Promise<void> {
  try {
    const normalizedPhone = normalizePhone(phone);
    const savedPhones = await getSavedLoginPhones();
    const updatedPhones = [
      normalizedPhone,
      ...savedPhones.filter((savedPhone) => savedPhone !== normalizedPhone),
    ];

    await setStoredToken(LOGIN_PHONES_KEY, JSON.stringify(updatedPhones));
    await setStoredToken(LAST_LOGIN_PHONE_KEY, normalizedPhone);
  } catch (error) {
    console.warn("Unable to save login numbers on this device.", error);
  }
}

function getAuthUrl(path: string): string {
  if (!API_BASE_URL) {
    throw new Error(
      getFriendlyErrorMessage(
        "Auth API is not configured. Set EXPO_PUBLIC_API_URL to your backend server origin.",
      ),
    );
  }

  return `${API_BASE_URL}/api/auth/${path}`;
}

async function getStoredToken(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof sessionStorage === "undefined"
      ? null
      : sessionStorage.getItem(key);
  }

  return SecureStore.getItemAsync(key);
}

async function setStoredToken(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof sessionStorage === "undefined") {
      throw new Error("Browser session storage is unavailable.");
    }
    sessionStorage.setItem(key, value);
    return;
  }

  await SecureStore.setItemAsync(key, value);
}

async function deleteStoredToken(key: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(key);
    }
    return;
  }

  await SecureStore.deleteItemAsync(key);
}

function getRequestError(error: unknown): Error {
  if (isAxiosError<ApiEnvelope<unknown>>(error)) {
    const message = error.response?.data?.message;
    if (message) {
      return new Error(
        getFriendlyErrorMessage(
          message,
          "We couldn't complete sign-in. Please try again.",
        ),
      );
    }

    if (error.response?.status === 401) {
      return new Error(
        getFriendlyErrorMessage("Your login session has expired."),
      );
    }

    if (error.code === "ECONNABORTED") {
      return new Error(
        getFriendlyErrorMessage("The auth server took too long to respond."),
      );
    }

    return new Error(
      getFriendlyErrorMessage(
        "Unable to reach the auth server. Check EXPO_PUBLIC_API_URL and try again.",
      ),
    );
  }

  if (error instanceof Error) {
    return new Error(
      getFriendlyErrorMessage(error, "We couldn't complete sign-in. Please try again."),
    );
  }

  return new Error(
    getFriendlyErrorMessage("The auth request failed."),
  );
}

async function post<T>(
  path: string,
  body: Record<string, string>,
): Promise<ApiEnvelope<T>> {
  try {
    const url = getAuthUrl(path);
    const response = await runApiRequest("POST", url, null, () =>
      axios.post<ApiEnvelope<T>>(url, body, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: { "Content-Type": "application/json" },
      }),
    );

    if (!response.data?.success) {
      throw new Error(response.data?.message || "The auth request failed.");
    }

    return response.data;
  } catch (error) {
    throw getRequestError(error);
  }
}

function requireUser<T extends { user?: AuthUser }>(
  data: T,
  message: string,
): asserts data is T & { user: AuthUser } {
  if (!data.user) {
    throw new Error(
      getFriendlyErrorMessage(
        message,
        "We couldn't finish setting up your account. Please try again.",
      ),
    );
  }
}

export const authApi = {
  async sendOtp(phone: string): Promise<OtpData> {
    const response = await post<OtpData>("send-otp", {
      phone: normalizePhone(phone),
    });
    if (response.data.signupToken) {
      await setStoredToken(SIGNUP_TOKEN_KEY, response.data.signupToken);
    } else {
      await deleteStoredToken(SIGNUP_TOKEN_KEY);
    }
    return response.data;
  },

  async resendOtp(phone: string): Promise<OtpData> {
    const phoneWithCountryCode = `91${normalizePhone(phone)}`;
    const response = await post<OtpData>("resend-otp", {
      phone: phoneWithCountryCode,
    });
    return response.data;
  },

  async verifyOtp(phone: string, otp: string): Promise<VerifyOtpData> {
    const response = await post<VerifyOtpData>("verify-otp", {
      phone: normalizePhone(phone),
      otp,
    });
    const data = response.data;
    requireUser(data, "The auth server did not return user details.");

    if (!data.user.isProfileCompleted) {
      if (!data.signupToken) {
        throw new Error(
          getFriendlyErrorMessage(
            "The auth server did not return a signup token.",
            "We couldn't finish setting up your account. Please try again.",
          ),
        );
      }
      await deleteStoredToken(ACCESS_TOKEN_KEY);
      await deleteStoredToken(CACHE_USER_ID_KEY);
      await setStoredToken(SIGNUP_TOKEN_KEY, data.signupToken);
      notifyAuthSessionChanged();
    } else {
      if (!data.accessToken) {
        throw new Error(
          getFriendlyErrorMessage(
            "The auth server did not return an access token.",
            "We couldn't finish signing you in. Please try again.",
          ),
        );
      }
      await deleteStoredToken(SIGNUP_TOKEN_KEY);
      await setStoredToken(ACCESS_TOKEN_KEY, data.accessToken);
      await setStoredToken(CACHE_USER_ID_KEY, data.user.id);
      await saveLastLoginPhone(phone);
      notifyAuthSessionChanged();
      registerPushDeviceAfterLogin(data.accessToken);
      void sendLoginWelcomeNotification().catch((error: unknown) => {
        console.error("Unable to send the login welcome notification.", error);
      });
    }

    return data;
  },

  async completeProfile(
    firstName: string,
    lastName: string,
  ): Promise<CompleteProfileData> {
    const signupToken = await getStoredToken(SIGNUP_TOKEN_KEY);
    if (!signupToken) {
      throw new Error("Your signup session has expired. Please verify your number again.");
    }

    const response = await post<CompleteProfileData>("complete-profile", {
      signupToken,
      firstName,
      lastName,
    });
    const data = response.data;
    requireUser(data, "The auth server did not return the completed profile.");

    if (!data.accessToken) {
      throw new Error(
        getFriendlyErrorMessage(
          "The auth server did not return an access token.",
          "We couldn't finish signing you in. Please try again.",
        ),
      );
    }

    await setStoredToken(ACCESS_TOKEN_KEY, data.accessToken);
    await setStoredToken(CACHE_USER_ID_KEY, data.user.id);
    await deleteStoredToken(SIGNUP_TOKEN_KEY);
    await saveLastLoginPhone(data.user.phone);
    notifyAuthSessionChanged();
    registerPushDeviceAfterLogin(data.accessToken);
    void sendLoginWelcomeNotification().catch((error: unknown) => {
      console.error("Unable to send the signup welcome notification.", error);
    });
    return data;
  },

  async abandonSignup(): Promise<void> {
    const signupToken = await getStoredToken(SIGNUP_TOKEN_KEY);
    if (!signupToken) {
      throw new Error(
        "Cannot cancel this signup because the send-otp response did not include a signupToken.",
      );
    }

    await post<unknown>("abandon-signup", { signupToken });
    await deleteStoredToken(SIGNUP_TOKEN_KEY);
  },

  async getAccessToken(): Promise<string | null> {
    return getStoredToken(ACCESS_TOKEN_KEY);
  },

  async getCacheUserId(): Promise<string | null> {
    return getStoredToken(CACHE_USER_ID_KEY);
  },

  async getLastLoginPhone(): Promise<string | null> {
    return (await getSavedLoginPhones())[0] ?? null;
  },

  async getSavedLoginPhones(): Promise<string[]> {
    return getSavedLoginPhones();
  },

  async rememberCacheUserId(userId: string): Promise<void> {
    if (userId) {
      await setStoredToken(CACHE_USER_ID_KEY, userId);
    }
  },

  async clearLocalSession(): Promise<void> {
    const accessToken = await getStoredToken(ACCESS_TOKEN_KEY);
    const cacheUserId = await getStoredToken(CACHE_USER_ID_KEY);
    const cacheIdentity = cacheUserId || accessToken;
    if (cacheIdentity) {
      try {
        await clearAccountPersistentCache(cacheIdentity);
      } catch (error) {
        console.warn("Unable to clear cached account data.", error);
      }
    }
    await deleteStoredToken(ACCESS_TOKEN_KEY);
    await deleteStoredToken(SIGNUP_TOKEN_KEY);
    await deleteStoredToken(CACHE_USER_ID_KEY);
    notifyAuthSessionChanged();
  },

  async logout(): Promise<void> {
    const accessToken = await getStoredToken(ACCESS_TOKEN_KEY);
    let signOutError: Error | undefined;

    if (accessToken) {
      try {
        await unregisterPushDeviceForUser(accessToken);
      } catch (error) {
        signOutError =
          error instanceof Error
            ? error
            : new Error("Unable to unregister this device for notifications.");
      }

      try {
        const url = getAuthUrl("signout");
        const response = await runApiRequest("POST", url, accessToken, () =>
          axios.post<ApiEnvelope<{ signedOut: boolean }>>(url, {}, {
            timeout: REQUEST_TIMEOUT_MS,
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
          }),
        );

        if (!response.data?.success || !response.data.data?.signedOut) {
          if (
            response.data?.message ===
            "Authentication session has ended. Please sign in again"
          ) {
            // The session has already been signed out on the server.
          } else {
            throw new Error(
              response.data?.message || "The server could not sign you out.",
            );
          }
        }
      } catch (error) {
        if (
          !(
            isAxiosError<ApiEnvelope<unknown>>(error) &&
            error.response?.data?.message ===
              "Authentication session has ended. Please sign in again"
          )
        ) {
          signOutError ??= getRequestError(error);
        }
      }
    }

    await authApi.clearLocalSession();
    if (signOutError) {
      throw signOutError;
    }
  },
};
