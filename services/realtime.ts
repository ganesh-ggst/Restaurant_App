import { io, type Socket } from "socket.io-client";
import { AppState } from "react-native";

import {
  authApi,
  subscribeToAuthSessionChanges,
} from "./api/auth";
import { profileApi } from "./api/profile";

export interface RealtimeUpdate {
  type: string;
  [key: string]: unknown;
}

type RealtimeUpdateListener = (update: RealtimeUpdate) => void;
type RealtimeConnectionListener = (connected: boolean) => void;

const REALTIME_URL = process.env.EXPO_PUBLIC_REALTIME_URL?.trim();
const SOCKET_PATH = "/socket.io";
const CONTROL_EVENT_TYPES = new Set([
  "authenticated",
  "auth.success",
  "connected",
  "heartbeat",
  "pong",
  "ready",
]);
const listeners = new Set<RealtimeUpdateListener>();
const connectionListeners = new Set<RealtimeConnectionListener>();
let realtimeConnected = false;

function setRealtimeConnected(connected: boolean): void {
  if (realtimeConnected === connected) return;
  realtimeConnected = connected;
  connectionListeners.forEach((listener) => {
    try {
      listener(connected);
    } catch (error) {
      console.warn("Unable to apply the real-time connection status.", error);
    }
  });
}

export function subscribeToRealtimeUpdates(
  listener: RealtimeUpdateListener,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeToRealtimeConnection(
  listener: RealtimeConnectionListener,
): () => void {
  connectionListeners.add(listener);
  listener(realtimeConnected);
  return () => connectionListeners.delete(listener);
}

function publishUpdate(update: RealtimeUpdate): void {
  listeners.forEach((listener) => {
    try {
      listener(update);
    } catch (error) {
      console.warn("Unable to apply a real-time update.", error);
    }
  });
}

function asUpdate(event: string, args: unknown[]): RealtimeUpdate {
  const payload = args.length === 1 ? args[0] : args;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return { ...(payload as Record<string, unknown>), type: event };
  }
  return { type: event, payload };
}

export function startRealtimeUpdates(): () => void {
  if (!REALTIME_URL) return () => undefined;

  let stopped = false;
  let generation = 0;
  let connectingGeneration: number | null = null;
  let authenticationRejected = false;
  let socket: Socket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;

  const clearReconnectTimer = () => {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
  };

  const closeSocket = () => {
    const activeSocket = socket;
    socket = null;
    setRealtimeConnected(false);
    if (!activeSocket) return;
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
  };

  const scheduleReconnect = () => {
    if (
      stopped ||
      authenticationRejected ||
      AppState.currentState !== "active" ||
      reconnectTimer
    ) {
      return;
    }

    const delay = Math.min(1_000 * 2 ** reconnectAttempt, 30_000);
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delay);
  };

  const connect = async () => {
    if (
      stopped ||
      AppState.currentState !== "active" ||
      connectingGeneration === generation ||
      socket
    ) {
      return;
    }

    const connectionGeneration = generation;
    connectingGeneration = connectionGeneration;
    let token: string | null;
    try {
      token = await authApi.getAccessToken();
    } catch (error) {
      if (connectingGeneration === connectionGeneration) {
        connectingGeneration = null;
      }
      if (connectionGeneration === generation) {
        console.warn(
          "Unable to read the session for the real-time connection.",
          error,
        );
        scheduleReconnect();
      }
      return;
    }
    if (stopped || connectionGeneration !== generation || !token) {
      if (connectingGeneration === connectionGeneration) {
        connectingGeneration = null;
      }
      return;
    }

    try {
      await profileApi.verifyCurrentSession(token);
    } catch (error) {
      if (
        connectingGeneration === connectionGeneration &&
        connectionGeneration === generation
      ) {
        connectingGeneration = null;
        console.warn(
          "Unable to verify the login before starting the real-time connection.",
          error,
        );
        scheduleReconnect();
      }
      return;
    }
    if (connectingGeneration === connectionGeneration) {
      connectingGeneration = null;
    }
    if (stopped || connectionGeneration !== generation) return;

    const nextSocket = io(REALTIME_URL, {
      path: SOCKET_PATH,
      transports: ["websocket"],
      auth: { token },
      autoConnect: false,
      reconnection: false,
    });
    socket = nextSocket;

    nextSocket.on("connect", () => {
      if (stopped || socket !== nextSocket) return;
      reconnectAttempt = 0;
      setRealtimeConnected(true);
    });

    nextSocket.onAny((event: string, ...args: unknown[]) => {
      if (socket !== nextSocket) return;
      if (CONTROL_EVENT_TYPES.has(event.toLowerCase())) return;
      publishUpdate(asUpdate(event, args));
    });

    nextSocket.on("connect_error", (error: Error) => {
      if (socket !== nextSocket) return;
      socket = null;
      setRealtimeConnected(false);
      nextSocket.removeAllListeners();
      nextSocket.disconnect();
      if (/authentication or authorization failed/i.test(error.message)) {
        authenticationRejected = true;
        console.warn(
          "Socket.IO authentication was rejected. Sign in again or ask the backend team to verify this account and JWT.",
        );
      } else {
        console.warn("The Socket.IO connection failed.", error.message);
        scheduleReconnect();
      }
    });

    nextSocket.on("disconnect", (reason: string) => {
      if (socket !== nextSocket) return;
      socket = null;
      setRealtimeConnected(false);
      nextSocket.removeAllListeners();
      if (reason !== "io client disconnect") {
        scheduleReconnect();
      }
    });

    nextSocket.connect();
  };

  const restart = () => {
    generation += 1;
    authenticationRejected = false;
    clearReconnectTimer();
    closeSocket();
    reconnectAttempt = 0;
    void connect();
  };

  const unsubscribeAuth = subscribeToAuthSessionChanges(restart);
  const appStateSubscription = AppState.addEventListener(
    "change",
    (state) => {
      if (state === "active") {
        restart();
      } else {
        generation += 1;
        connectingGeneration = null;
        clearReconnectTimer();
        closeSocket();
      }
    },
  );

  void connect();

  return () => {
    stopped = true;
    generation += 1;
    clearReconnectTimer();
    unsubscribeAuth();
    appStateSubscription.remove();
    closeSocket();
  };
}
