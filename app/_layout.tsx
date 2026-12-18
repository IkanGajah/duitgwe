import { Stack } from 'expo-router';
import { SQLiteProvider, SQLiteDatabase } from 'expo-sqlite';
import * as FileSystem from 'expo-file-system';
import { StatusBar } from 'expo-status-bar';
import { configureNotificationHandler } from '@/utils/notifications';

configureNotificationHandler();

export default function RootLayout() {
  return (
    // Kita membungkus seluruh navigasi aplikasi dengan SQLiteProvider
    // Agar semua halaman di dalamnya bisa akses database
    <SQLiteProvider databaseName="keuanganku_v2.db" onInit={migrateDbIfNeeded}>
      <StatusBar style="light" /> 
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </SQLiteProvider>
  );
}

// --- FUNGSI MIGRASI DATABASE (Dipindah kesini) ---
async function migrateDbIfNeeded(db: SQLiteDatabase) {
  const DATABASE_VERSION = 3;
  
  // Cek versi database
  let result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let currentDbVersion = result ? result.user_version : 0;
  
  if (currentDbVersion >= DATABASE_VERSION) {
    return;
  }

  await db.execAsync(`PRAGMA journal_mode = WAL;`);

  // Buat Tabel awal
  if (currentDbVersion < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, type TEXT);
      CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, type TEXT);
      CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, amount INTEGER, type TEXT, description TEXT, account_id INTEGER, category_id INTEGER, date TEXT, transfer_group TEXT, FOREIGN KEY(account_id) REFERENCES accounts(id), FOREIGN KEY(category_id) REFERENCES categories(id));
    `);
  }

  // Tabel pengaturan (untuk pengingat harian, dll)
  if (currentDbVersion < 2) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    `);
  }

  // Tambah kolom transfer_group untuk menandai pasangan transaksi transfer
  if (currentDbVersion < 3) {
    const tableInfo = await db.getAllAsync<{ name: string }>('PRAGMA table_info(transactions)');
    if (!tableInfo.some(column => column.name === 'transfer_group')) {
      await db.execAsync(`ALTER TABLE transactions ADD COLUMN transfer_group TEXT;`);
    }
  }
  
  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
}