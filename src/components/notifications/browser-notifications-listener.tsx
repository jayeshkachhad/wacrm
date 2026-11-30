"use client";

import { useEffect } from "react";
import { useBrowserNotifications, useBrowserNotifyPref } from "@/hooks/use-browser-notifications";
import { getNotificationPermission } from "@/lib/notifications/browser-notify";
import { subscribeToWebPush } from "@/lib/notifications/push-client";

/**
 * Headless. Mount ONCE per signed-in dashboard tab (the dashboard
 * shell, below the auth gate) so notifications for new customer
 * messages fire on every dashboard page, and background Web Push
 * subscriptions remain active when the browser is closed.
 */
export function BrowserNotificationsListener() {
  useBrowserNotifications();
  const enabled = useBrowserNotifyPref();

  useEffect(() => {
    if (enabled && getNotificationPermission() === "granted") {
      subscribeToWebPush().catch((err) => {
        console.warn("[BrowserNotificationsListener] Web Push background sync:", err);
      });
    }
  }, [enabled]);

  return null;
}
