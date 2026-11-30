import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";

import {
  subscribeToRealtimeConnection,
  subscribeToRealtimeUpdates,
} from "../services/realtime";

export function useAutoRefresh(
  refresh: () => void | Promise<void>,
  enabled = true,
  intervalMs = 10_000,
  pollWhileConnected = false,
): void {
  const refreshRef = useRef(refresh);
  const inFlightRef = useRef(false);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined;

      let isFocused = true;
      let queuedRefresh = false;
      let hasConnectionState = false;
      let wasConnected = false;
      let lastRealtimeRefreshAt = 0;
      let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
      let interval: ReturnType<typeof setInterval> | null = null;
      const runRefresh = () => {
        if (!isFocused || AppState.currentState !== "active") return;
        if (inFlightRef.current) {
          queuedRefresh = true;
          return;
        }
        inFlightRef.current = true;
        void Promise.resolve()
          .then(() => refreshRef.current())
          .catch((error: unknown) => {
            console.error(
              "Automatic screen refresh failed.",
              error instanceof Error ? error.message : error,
            );
          })
          .finally(() => {
            inFlightRef.current = false;
            if (queuedRefresh) {
              queuedRefresh = false;
              runRefresh();
            }
          });
      };

      const updateFallbackPolling = (connected: boolean) => {
        if (interval) clearInterval(interval);
        interval = null;
        if (hasConnectionState && !wasConnected && connected) {
          runRefresh();
        }
        hasConnectionState = true;
        wasConnected = connected;
        if (pollWhileConnected || !connected) {
          interval = setInterval(
            runRefresh,
            pollWhileConnected
              ? Math.max(intervalMs, 30_000)
              : Math.max(intervalMs, 60_000),
          );
        }
      };
      const unsubscribeConnection = subscribeToRealtimeConnection(
        updateFallbackPolling,
      );
      const unsubscribeRealtime = subscribeToRealtimeUpdates(() => {
        if (realtimeTimer) return;
        const delay = Math.max(
          0,
          1_000 - (Date.now() - lastRealtimeRefreshAt),
        );
        realtimeTimer = setTimeout(() => {
          realtimeTimer = null;
          lastRealtimeRefreshAt = Date.now();
          runRefresh();
        }, delay);
      });

      return () => {
        isFocused = false;
        if (interval) clearInterval(interval);
        unsubscribeConnection();
        unsubscribeRealtime();
        if (realtimeTimer) clearTimeout(realtimeTimer);
      };
    }, [enabled, intervalMs, pollWhileConnected]),
  );
}
