import axios, { isAxiosError } from "axios";

import { getFriendlyErrorMessage } from "../../utils/friendly-error";

export interface PushDeviceRegistration {
  deviceId: string;
  platform: string;
  deviceName: string;
  offersEnabled: boolean;
  isActive?: boolean;
  lastRegisteredAt?: string;
  lastSeenAt?: string;
}

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getApiMessage(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.message === "string" ? value.message : undefined;
}

function normalizeAccessToken(accessToken: string): string {
  const token = accessToken.trim().replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    throw new Error("Your login session is missing. Please sign in again.");
  }
  return token;
}

function parseRegistrationResponse(value: unknown): PushDeviceRegistration {
  let data = value;
  if (isRecord(value) && "success" in value) {
    if (value.success !== true) {
      throw new Error(
        getApiMessage(value) || "The server could not register this device.",
      );
    }
    data = value.data;
  }

  if (
    !isRecord(data) ||
    typeof data.deviceId !== "string" ||
    typeof data.platform !== "string" ||
    typeof data.deviceName !== "string" ||
    typeof data.offersEnabled !== "boolean"
  ) {
    throw new Error("The server returned invalid push device details.");
  }

  return {
    deviceId: data.deviceId,
    platform: data.platform,
    deviceName: data.deviceName,
    offersEnabled: data.offersEnabled,
    ...(typeof data.isActive === "boolean" ? { isActive: data.isActive } : {}),
    ...(typeof data.lastRegisteredAt === "string"
      ? { lastRegisteredAt: data.lastRegisteredAt }
      : {}),
    ...(typeof data.lastSeenAt === "string"
      ? { lastSeenAt: data.lastSeenAt }
      : {}),
  };
}

function parseUnregisterResponse(
  value: unknown,
): { deviceId?: string; unregistered?: boolean } {
  if (!isRecord(value) || value.success !== true) {
    throw new Error(
      getApiMessage(value) || "The server could not unregister this device.",
    );
  }
  if (!isRecord(value.data)) {
    throw new Error("The server returned no device unregistration details.");
  }

  return {
    ...(typeof value.data.deviceId === "string"
      ? { deviceId: value.data.deviceId }
      : {}),
    ...(typeof value.data.unregistered === "boolean"
      ? { unregistered: value.data.unregistered }
      : {}),
  };
}

async function request<T>(
  method: "POST" | "DELETE",
  path: string,
  accessToken: string,
  parseResponse: (value: unknown) => T,
  body?: Record<string, unknown>,
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error(
      getFriendlyErrorMessage(
        "API is not configured. Set EXPO_PUBLIC_API_URL to your backend server origin.",
      ),
    );
  }

  const bearerToken = normalizeAccessToken(accessToken);
  const url = `${API_BASE_URL}/api/notifications/devices${path}`;
  console.info("[Push notifications] HTTP request starting", {
    method,
    url,
    authorizationHeaderAttached: true,
    bearerPrefixNormalized: /^Bearer\s/i.test(accessToken.trim()),
  });

  try {
    const response = await axios.request<unknown>({
      method,
      url,
      data: body,
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bearerToken}`,
      },
    });

    const envelope = isRecord(response.data) ? response.data : null;
    console.info("[Push notifications] HTTP response received", {
      method,
      url,
      status: response.status,
      success: typeof envelope?.success === "boolean" ? envelope.success : null,
      message: getApiMessage(response.data),
    });

    return parseResponse(response.data);
  } catch (error) {
    if (isAxiosError<unknown>(error)) {
      console.error("[Push notifications] HTTP request failed", {
        method,
        url,
        status: error.response?.status ?? null,
        code: error.code ?? null,
        authorizationHeaderAttached: true,
      });

      const message = getApiMessage(error.response?.data);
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
  const endpoint = `${API_BASE_URL ?? "(not configured)"}/api/notifications/devices/register`;
  console.info("[Push notifications] Register request", {
    endpoint,
    deviceId: device.deviceId,
    authorizationHeaderAttached: Boolean(accessToken.trim()),
    bearerPrefixProvided: /^Bearer\s/i.test(accessToken.trim()),
  });

  try {
    const data = await request<PushDeviceRegistration>(
      "POST",
      "/register",
      accessToken,
      parseRegistrationResponse,
      device,
    );
    console.info("[Push notifications] Register response", {
      deviceId: data.deviceId,
      isActive: data.isActive,
    });

    if (data.deviceId !== device.deviceId) {
      throw new Error("The server returned invalid push device details.");
    }
    return data;
  } catch (error) {
    console.error("[Push notifications] Register request failed", {
      endpoint,
      deviceId: device.deviceId,
      authorizationHeaderAttached: Boolean(accessToken.trim()),
      message: error instanceof Error ? error.message : "Unknown request error",
    });
    throw error;
  }
}

export async function unregisterPushDevice(
  accessToken: string,
  deviceId: string,
): Promise<void> {
  console.info("[Push notifications] Unregister request", {
    deviceId,
    authorizationHeaderAttached: Boolean(accessToken),
  });

  const data = await request<{ deviceId?: string; unregistered?: boolean }>(
    "DELETE",
    `/${encodeURIComponent(deviceId)}`,
    accessToken,
    parseUnregisterResponse,
  );
  console.info("[Push notifications] Unregister response", {
    deviceId: data.deviceId ?? null,
    unregistered: data.unregistered ?? null,
  });

  if (data.unregistered !== true) {
    throw new Error(
      "You have been signed out, but we could not disconnect this device from notifications. Please try again later.",
    );
  }
}
