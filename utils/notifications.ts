import Constants from 'expo-constants';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Linking, Platform } from 'react-native';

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
const REMINDER_NOTIFICATION_ID = 'duitgwe-daily-reminder';
const CHANNEL_ID = 'daily-reminder';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function configureNotificationHandler() {
  if (Platform.OS === 'web') return;

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch (error) {
    console.error('[notifications] Gagal mengatur handler notifikasi:', error);
  }
}

async function ensureAndroidChannel(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;

  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Pengingat Harian',
      description: 'Pengingat untuk mencatat transaksi harian',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: 'default',
    });
    return true;
  } catch (error) {
    // Channel gagal dibuat bukan alasan untuk menggagalkan penjadwalan;
    // notifikasi masih bisa dijadwalkan memakai channel fallback.
    console.error('[notifications] Gagal membuat channel notifikasi Android:', error);
    return false;
  }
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

  let step = 'memeriksa izin notifikasi';

  try {
    const currentPermission = await Notifications.getPermissionsAsync();
    let granted = currentPermission.granted;

    if (!granted) {
      if (!currentPermission.canAskAgain) {
        return {
          success: false,
          message: 'Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan perangkat.',
        };
      }
      step = 'meminta izin notifikasi';
      const requestedPermission = await Notifications.requestPermissionsAsync();
      granted = requestedPermission.granted;
    }

    if (!granted) {
      return {
        success: false,
        message: 'Izin notifikasi diperlukan untuk mengaktifkan pengingat harian.',
      };
    }

    step = 'menyiapkan channel notifikasi';
    const channelReady = await ensureAndroidChannel();

    step = 'menghapus jadwal pengingat lama';
    await Notifications.cancelScheduledNotificationAsync(REMINDER_NOTIFICATION_ID);

    step = 'menjadwalkan pengingat harian';
    const trigger: Notifications.DailyTriggerInput =
      Platform.OS === 'android' && channelReady
        ? {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour,
            minute,
            channelId: CHANNEL_ID,
          }
        : {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour,
            minute,
          };

    await Notifications.scheduleNotificationAsync({
      identifier: REMINDER_NOTIFICATION_ID,
      content: {
        title: 'Pengingat DuitGwe',
        body: 'Jangan lupa catat pemasukan dan pengeluaran hari ini ya!',
        sound: 'default',
      },
      trigger,
    });

    step = 'memverifikasi jadwal pengingat';
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const isScheduled = scheduled.some(
      item => item.identifier === REMINDER_NOTIFICATION_ID
    );

    if (!isScheduled) {
      return {
        success: false,
        message:
          'Gagal mengatur notifikasi pengingat harian: jadwal tidak ditemukan setelah disimpan. ' +
          'Jika memakai APK release, pastikan build ulang setelah update.',
      };
    }

    return { success: true };
  } catch (error) {
    console.error(`[notifications] Gagal mengatur pengingat (${step}):`, error);
    return {
      success: false,
      message: `Gagal mengatur notifikasi pengingat harian (${step}): ${getErrorMessage(error)}`,
    };
  }
}

export async function cancelDailyReminder() {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(REMINDER_NOTIFICATION_ID);
  } catch (error) {
    console.error('[notifications] Gagal membatalkan pengingat harian:', error);
  }
}

export function needsExactAlarmPermission(): boolean {
  return Platform.OS === 'android' && Number(Platform.Version) >= 31;
}

export async function openExactAlarmSettings() {
  if (!needsExactAlarmPermission()) return;

  try {
    const packageName =
      Constants.expoConfig?.android?.package ?? Constants.applicationId;
    await IntentLauncher.startActivityAsync(
      'android.settings.REQUEST_SCHEDULE_EXACT_ALARM',
      packageName ? { data: `package:${packageName}` } : undefined
    );
  } catch (error) {
    console.error('[notifications] Gagal membuka pengaturan alarm tepat waktu:', error);
    try {
      await Linking.openSettings();
    } catch (settingsError) {
      console.error('[notifications] Gagal membuka pengaturan aplikasi:', settingsError);
    }
  }
}
