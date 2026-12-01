import axios, { isAxiosError } from "axios";

import { getFriendlyErrorMessage } from "../../utils/friendly-error";

export interface PushDeviceRegistration {
  deviceId: string;
  platform: string;
  deviceName: string;
  isActive: boolean;
  offersEnabled: boolean;
  lastRegisteredAt: string;
  lastSeenAt: string;
}

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data?: T;
}

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 15_000;

async function request<T>(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  accessToken: string,
  body?: Record<string, unknown>,
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error(
      getFriendlyErrorMessage(
        "API is not configured. Set EXPO_PUBLIC_API_URL to your backend server origin.",
      ),
    );
  }

  try {
    const response = await axios.request<ApiEnvelope<T>>({
      method,
      url: `${API_BASE_URL}/api/notifications/devices${path}`,
      data: body,
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.data?.success || response.data.data === undefined) {
      throw new Error(
        response.data?.message || "The notification API returned no data.",
      );
    }

    return response.data.data;
  } catch (error) {
    if (isAxiosError<ApiEnvelope<unknown>>(error)) {
      const message = error.response?.data?.message;
      if (message) throw new Error(getFriendlyErrorMessage(message));
      if (error.response) {
        throw new Error(
          getFriendlyErrorMessage(
            `The server returned an error (${error.response.status}).`,
          ),
        );
      }
      if (error.code === "ECONNABORTED") {
        throw new Error(
          getFriendlyErrorMessage("The server took too long to respond."),
        );
      }
      throw new Error(
        getFriendlyErrorMessage(
          "Unable to reach the server. Check EXPO_PUBLIC_API_URL and try again.",
        ),
      );
    }

    throw error instanceof Error
      ? new Error(getFriendlyErrorMessage(error))
      : new Error("The notification request failed.");
  }
}

export async function registerPushDevice(
  accessToken: string,
  device: {
    deviceId: string;
    expoPushToken: string;
    platform: string;
    deviceName: string;
    offersEnabled: boolean;
  },
): Promise<PushDeviceRegistration> {
  const data = await request<PushDeviceRegistration>(
    "POST",
    "/register",
    accessToken,
    device,
  );
  if (data.deviceId !== device.deviceId || typeof data.offersEnabled !== "boolean") {
    throw new Error("The server returned invalid push device details.");
  }
  return data;
}

export async function updatePushDeviceOffers(
  accessToken: string,
  deviceId: string,
  offersEnabled: boolean,
): Promise<PushDeviceRegistration> {
  const data = await request<PushDeviceRegistration>(
    "PATCH",
    `/${encodeURIComponent(deviceId)}/preferences`,
    accessToken,
    { offersEnabled },
  );
  if (data.deviceId !== deviceId || data.offersEnabled !== offersEnabled) {
    throw new Error("The server returned invalid push preference details.");
  }
  return data;
}

export async function unregisterPushDevice(
  accessToken: string,
  deviceId: string,
): Promise<void> {
  const data = await request<{ deviceId: string; unregistered: boolean }>(
    "DELETE",
    `/${encodeURIComponent(deviceId)}`,
    accessToken,
  );
  if (data.deviceId !== deviceId || data.unregistered !== true) {
    throw new Error("The server did not confirm push device unregistration.");
  }
}
