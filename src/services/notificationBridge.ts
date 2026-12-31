import { isAndroidPlatform } from './platform';
import type { ReminderPayload, ReminderScheduleResult } from './notificationProjection';

export const NOTIFICATION_STATUS_EVENT = 'trackly:notifications-status';

export type NativeNotificationResult = ReminderScheduleResult & {
  granted?: boolean;
  notificationsEnabled?: boolean;
};

type NativeNotifications = {
  replace: (options: { ownerId: string; payload: string }) => Promise<NativeNotificationResult>;
  clear: () => Promise<NativeNotificationResult>;
  status: () => Promise<NativeNotificationResult>;
  restore: () => Promise<NativeNotificationResult>;
  requestPermission: () => Promise<NativeNotificationResult>;
};

let nativePromise: Promise<NativeNotifications | null> | undefined;

function nativeNotifications(): Promise<NativeNotifications | null> {
  if (!isAndroidPlatform()) return Promise.resolve(null);
  if (!nativePromise) {
    nativePromise = import('@capacitor/core').then(({ registerPlugin }) =>
      registerPlugin<NativeNotifications>('TracklyNotifications'),
    );
  }
  return nativePromise;
}

/** Sends only the whitelisted reminder projection, never auth or Google payloads. */
export async function publishReminderPayload(
  payload: ReminderPayload,
): Promise<NativeNotificationResult | null> {
  const native = await nativeNotifications();
  if (!native) return null;
  if (!payload.enabled || !payload.ownerId) {
    return native.clear();
  }
  return native.replace({ ownerId: payload.ownerId, payload: JSON.stringify(payload) });
}

export async function clearReminderNotifications(): Promise<NativeNotificationResult | null> {
  const native = await nativeNotifications();
  return native ? native.clear() : null;
}

export async function getNotificationStatus(): Promise<NativeNotificationResult | null> {
  const native = await nativeNotifications();
  return native ? native.status() : null;
}

export async function restoreReminderNotifications(): Promise<NativeNotificationResult | null> {
  const native = await nativeNotifications();
  return native ? native.restore() : null;
}

export async function requestNotificationPermission(): Promise<NativeNotificationResult | null> {
  const native = await nativeNotifications();
  return native ? native.requestPermission() : null;
}
