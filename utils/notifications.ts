import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

export interface ReminderSettings {
  enabled: boolean;
  hour: number;
  minute: number;
}

export const DEFAULT_REMINDER: ReminderSettings = {
  enabled: false,
  hour: 20,
  minute: 0,
};

const REMINDER_KEY = 'daily_reminder';
const CHANNEL_ID = 'daily-reminder';

export function configureNotificationHandler() {
  if (Platform.OS === 'web') return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Pengingat Harian',
    description: 'Pengingat untuk mencatat transaksi harian',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: 'default',
  });
}

export async function loadReminderSettings(db: SQLiteDatabase): Promise<ReminderSettings> {
  try {
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM settings WHERE key = ?',
      [REMINDER_KEY]
    );
    if (!row) return { ...DEFAULT_REMINDER };

    const parsed = JSON.parse(row.value);
    const hour = Number(parsed?.hour);
    const minute = Number(parsed?.minute);

    return {
      enabled: Boolean(parsed?.enabled),
      hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : DEFAULT_REMINDER.hour,
      minute: Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : DEFAULT_REMINDER.minute,
    };
  } catch {
    return { ...DEFAULT_REMINDER };
  }
}

export async function saveReminderSettings(db: SQLiteDatabase, settings: ReminderSettings) {
  await db.runAsync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    [REMINDER_KEY, JSON.stringify(settings)]
  );
}

export async function scheduleDailyReminder(
  hour: number,
  minute: number
): Promise<{ success: boolean; message?: string }> {
  if (Platform.OS === 'web') {
    return { success: false, message: 'Pengingat harian tidak tersedia di versi web.' };
  }

  try {
    await ensureAndroidChannel();

    const currentPermission = await Notifications.getPermissionsAsync();
    let granted = currentPermission.granted;

    if (!granted) {
      if (!currentPermission.canAskAgain) {
        return {
          success: false,
          message: 'Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan perangkat.',
        };
      }
      const requestedPermission = await Notifications.requestPermissionsAsync();
      granted = requestedPermission.granted;
    }

    if (!granted) {
      return {
        success: false,
        message: 'Izin notifikasi diperlukan untuk mengaktifkan pengingat harian.',
      };
    }

    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Pengingat DuitGwe',
        body: 'Jangan lupa catat pemasukan dan pengeluaran hari ini ya!',
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: CHANNEL_ID,
      },
    });

    return { success: true };
  } catch {
    return { success: false, message: 'Gagal mengatur notifikasi pengingat harian.' };
  }
}

export async function cancelDailyReminder() {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Abaikan jika modul notifikasi tidak tersedia.
  }
}
