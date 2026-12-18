import { TimePicker } from '@/components/time-picker';
import { Account, Category, Transaction } from '@/types/types';
import { useFocusEffect } from '@react-navigation/native';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import { Alert, FlatList, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function HistoryScreen() {
  const db = useSQLiteContext();
  
  // --- STATE DATA ---
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [report, setReport] = useState({ income: 0, expense: 0 });

  // --- STATE FILTER ---
  // Default bulan adalah bulan saat ini (Format: YYYY-MM)
  // null berarti menampilkan semua waktu (tidak terbatas satu bulan)
  const getCurrentMonth = () => new Date().toISOString().substring(0, 7);
  const [filterMonth, setFilterMonth] = useState<string | null>(() => getCurrentMonth());
  const [filterCategoryId, setFilterCategoryId] = useState<number | null>(null);
  const [filterAccountId, setFilterAccountId] = useState<number | null>(null);

  // --- STATE MODAL ---
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedIdToDelete, setSelectedIdToDelete] = useState<number | null>(null);
  const [filterModalVisible, setFilterModalVisible] = useState(false);

  // --- STATE EDIT TRANSAKSI ---
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [editingTransferRows, setEditingTransferRows] = useState<Transaction[]>([]);
  const [editType, setEditType] = useState<'income' | 'expense' | 'transfer'>('expense');
  const [editAmount, setEditAmount] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategoryId, setEditCategoryId] = useState<number | null>(null);
  const [editAccountId, setEditAccountId] = useState<number | null>(null);
  const [editAccountId2, setEditAccountId2] = useState<number | null>(null);
  const [editDateStr, setEditDateStr] = useState('');
  const [editHour, setEditHour] = useState(0);
  const [editMinute, setEditMinute] = useState(0);

  useFocusEffect(
    useCallback(() => { 
      fetchFiltersData(); 
      fetchTransactionsAndReport(); 
    }, [filterMonth, filterCategoryId, filterAccountId])
  );

  // 1. Ambil data Kategori & Dompet untuk pilihan Filter
  const fetchFiltersData = async () => {
    setCategories(await db.getAllAsync<Category>("SELECT * FROM categories"));
    setAccounts(await db.getAllAsync<Account>("SELECT * FROM accounts"));
  };

  // 2. Ambil Transaksi & Hitung Laporan berdasarkan Filter
  const fetchTransactionsAndReport = async () => {
    // QUERY UNTUK LIST TRANSAKSI BAWAH (Tampilkan Semua, Termasuk Transfer)
    let listQueryStr = `SELECT t.id, t.amount, t.type, t.description, t.date, t.category_id, t.account_id, t.transfer_group, c.name as category, a.name as account 
                        FROM transactions t 
                        LEFT JOIN categories c ON t.category_id = c.id 
                        LEFT JOIN accounts a ON t.account_id = a.id 
                        WHERE 1=1`;
    
    // Parameter bulan hanya ditambahkan jika bukan mode "Semua Waktu"
    const listParams: any[] = [];
    if (filterMonth !== null) {
      listQueryStr += " AND t.date LIKE ?";
      listParams.push(`${filterMonth}%`);
    }

    // Tambah filter Kategori jika dipilih
    if (filterCategoryId !== null) { 
      listQueryStr += " AND t.category_id = ?"; 
      listParams.push(filterCategoryId); 
    }
    // Tambah filter Dompet jika dipilih
    if (filterAccountId !== null) { 
      listQueryStr += " AND t.account_id = ?"; 
      listParams.push(filterAccountId); 
    }
    listQueryStr += " ORDER BY t.date DESC, t.id DESC";
    const transResult = await db.getAllAsync<Transaction>(listQueryStr, listParams);
    setTransactions(transResult);

    // 2. QUERY UNTUK LAPORAN ATAS (KECUALIKAN TRANSFER -> category_id IS NOT NULL)
    let reportQueryStr = `SELECT t.type, SUM(t.amount) as total 
                          FROM transactions t 
                          WHERE t.category_id IS NOT NULL`;
    const reportParams: any[] = [];
    if (filterMonth !== null) {
      reportQueryStr += " AND t.date LIKE ?";
      reportParams.push(`${filterMonth}%`);
    }

    if (filterCategoryId !== null) { reportQueryStr += " AND t.category_id = ?"; reportParams.push(filterCategoryId); }
    if (filterAccountId !== null) { reportQueryStr += " AND t.account_id = ?"; reportParams.push(filterAccountId); }
    reportQueryStr += " GROUP BY t.type";
    const reportResult = await db.getAllAsync<{type: string, total: number}>(reportQueryStr, reportParams);
    
    let inc = 0; let exp = 0;
    reportResult.forEach(row => {
      if(row.type === 'income') inc = row.total;
      if(row.type === 'expense') exp = row.total;
    });
    setReport({ income: inc, expense: exp });
  };

// --- FUNGSI NAVIGASI BULAN (UPDATE: FIX TIMEZONE BUG) ---
  const changeMonth = (offset: number) => {
    if (filterMonth === null) return;
    const [year, month] = filterMonth.split('-').map(Number);
    
    let newMonth = month - 1 + offset; // Index bulan di JS mulai dari 0
    let newYear = year;

    // Jika lewat Desember, maju ke tahun depan
    if (newMonth > 11) {
      newMonth = 0;
      newYear++;
    } 
    // Jika mundur sebelum Januari, mundur ke tahun lalu
    else if (newMonth < 0) {
      newMonth = 11;
      newYear--;
    }

    // Gabungkan kembali jadi format YYYY-MM (tambahkan angka 0 di depan jika bulan < 10)
    const mm = String(newMonth + 1).padStart(2, '0');
    setFilterMonth(`${newYear}-${mm}`);
  };

  const getMonthName = (yyyymm: string) => {
    const [year, month] = yyyymm.split('-');
    const date = new Date(parseInt(year), parseInt(month) - 1, 1);
    return date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  };

  // --- FUNGSI EDIT TRANSAKSI ---
  const findTransferPair = async (item: Transaction): Promise<Transaction[]> => {
    if (item.transfer_group) {
      return await db.getAllAsync<Transaction>(
        `SELECT id, amount, type, description, date, account_id, category_id, transfer_group
         FROM transactions WHERE transfer_group = ? ORDER BY id`,
        [item.transfer_group]
      );
    }

    const partner = await db.getFirstAsync<Transaction>(
      `SELECT id, amount, type, description, date, account_id, category_id, transfer_group
       FROM transactions
       WHERE id != ? AND category_id IS NULL AND transfer_group IS NULL
         AND date = ? AND amount = ? AND type = ? AND account_id != ?
       ORDER BY ABS(id - ?) LIMIT 1`,
      [
        item.id,
        item.date,
        item.amount,
        item.type === 'income' ? 'expense' : 'income',
        item.account_id,
        item.id,
      ]
    );

    return partner ? [item, partner] : [item];
  };

  const formatAmountInput = (value: number | string) => {
    const numericText = String(value).replace(/[^0-9]/g, '');
    return numericText.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  };

  const handleEditAmountChange = (text: string) => {
    setEditAmount(formatAmountInput(text));
  };

  const toLocalDateString = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const formatEditDate = (dateStr: string) => {
    const [year, month, day] = dateStr.split('-').map(Number);
    if (!year || !month || !day) return dateStr;
    return new Date(year, month - 1, day).toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const adjustEditDate = (deltaDays: number) => {
    const [year, month, day] = editDateStr.split('-').map(Number);
    if (!year || !month || !day) return;
    const newDate = new Date(year, month - 1, day + deltaDays);
    setEditDateStr(toLocalDateString(newDate));
  };

  const openEditTransaction = async (item: Transaction) => {
    const date = new Date(item.date);
    const isTransfer = item.category_id === null;

    setEditingTransaction(item);
    setEditAmount(formatAmountInput(item.amount));
    setEditCategoryId(item.category_id);
    setEditAccountId(item.account_id);
    setEditAccountId2(null);
    setEditingTransferRows([]);
    setEditDateStr(toLocalDateString(date));
    setEditHour(date.getHours());
    setEditMinute(date.getMinutes());

    if (isTransfer) {
      setEditType('transfer');
      const pairRows = await findTransferPair(item);
      setEditingTransferRows(pairRows);

      const sourceRow = pairRows.find(row => row.type === 'expense');
      const destRow = pairRows.find(row => row.type === 'income');
      setEditAccountId(sourceRow?.account_id ?? null);
      setEditAccountId2(destRow?.account_id ?? null);

      const sourceName = accounts.find(acc => acc.id === sourceRow?.account_id)?.name;
      const destName = accounts.find(acc => acc.id === destRow?.account_id)?.name;
      const isAutoDescription =
        item.description === `Transfer ke ${destName}` || item.description === `Transfer dari ${sourceName}`;
      setEditDescription(isAutoDescription ? '' : (item.description ?? ''));
    } else {
      setEditType(item.type);
      setEditDescription(item.description ?? '');
    }

    setEditModalVisible(true);
  };

  const closeEditModal = () => {
    setEditModalVisible(false);
    setEditingTransaction(null);
    setEditingTransferRows([]);
  };

  const saveEditTransaction = async () => {
    if (!editingTransaction) return;

    const cleanAmount = parseInt(editAmount.replace(/\./g, ''));
    if (!cleanAmount || cleanAmount <= 0) return Alert.alert('Error', 'Masukkan jumlah uang yang valid');

    const [year, month, day] = editDateStr.split('-').map(Number);
    if (!year || !month || !day) return Alert.alert('Error', 'Tanggal tidak valid');

    const dateIso = new Date(year, month - 1, day, editHour, editMinute, 0, 0).toISOString();
    const wasTransfer = editingTransaction.category_id === null;

    if (editType === 'transfer') {
      if (!editAccountId || !editAccountId2) return Alert.alert('Error', 'Pilih dompet asal dan tujuan');
      if (editAccountId === editAccountId2) return Alert.alert('Error', 'Dompet asal dan tujuan tidak boleh sama');

      const sourceName = accounts.find(acc => acc.id === editAccountId)?.name ?? '';
      const destName = accounts.find(acc => acc.id === editAccountId2)?.name ?? '';
      const note = editDescription.trim();
      const sourceDescription = note || `Transfer ke ${destName}`;
      const destDescription = note || `Transfer dari ${sourceName}`;
      const transferGroup =
        editingTransaction.transfer_group || `trf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const sourceRow = wasTransfer ? editingTransferRows.find(row => row.type === 'expense') : undefined;
      const destRow = wasTransfer ? editingTransferRows.find(row => row.type === 'income') : undefined;

      if (sourceRow && destRow && sourceRow.id !== destRow.id) {
        await db.runAsync(
          "UPDATE transactions SET amount = ?, type = 'expense', description = ?, account_id = ?, category_id = NULL, date = ?, transfer_group = ? WHERE id = ?",
          [cleanAmount, sourceDescription, editAccountId, dateIso, transferGroup, sourceRow.id]
        );
        await db.runAsync(
          "UPDATE transactions SET amount = ?, type = 'income', description = ?, account_id = ?, category_id = NULL, date = ?, transfer_group = ? WHERE id = ?",
          [cleanAmount, destDescription, editAccountId2, dateIso, transferGroup, destRow.id]
        );
      } else {
        await db.runAsync(
          "UPDATE transactions SET amount = ?, type = 'expense', description = ?, account_id = ?, category_id = NULL, date = ?, transfer_group = ? WHERE id = ?",
          [cleanAmount, sourceDescription, editAccountId, dateIso, transferGroup, editingTransaction.id]
        );
        await db.runAsync(
          "INSERT INTO transactions (amount, type, description, account_id, category_id, date, transfer_group) VALUES (?, 'income', ?, ?, NULL, ?, ?)",
          [cleanAmount, destDescription, editAccountId2, dateIso, transferGroup]
        );
      }
    } else {
      if (!editCategoryId || !editAccountId) return Alert.alert('Error', 'Pilih kategori dan dompet');

      await db.runAsync(
        "UPDATE transactions SET amount = ?, type = ?, description = ?, account_id = ?, category_id = ?, date = ?, transfer_group = NULL WHERE id = ?",
        [cleanAmount, editType, editDescription, editAccountId, editCategoryId, dateIso, editingTransaction.id]
      );

      if (wasTransfer) {
        const partnerIds = editingTransferRows
          .filter(row => row.id !== editingTransaction.id)
          .map(row => row.id);
        if (partnerIds.length > 0) {
          await db.runAsync(
            `DELETE FROM transactions WHERE id IN (${partnerIds.map(() => '?').join(',')})`,
            partnerIds
          );
        }
      }
    }

    closeEditModal();
    fetchTransactionsAndReport();
  };

  // --- FUNGSI HAPUS ---
  const confirmDelete = (id: number) => { setSelectedIdToDelete(id); setDeleteModalVisible(true); };
  const executeDelete = async () => {
    if (selectedIdToDelete !== null) {
      const item = transactions.find(t => t.id === selectedIdToDelete);
      if (item && item.category_id === null) {
        const pairRows = await findTransferPair(item);
        const ids = pairRows.map(row => row.id);
        await db.runAsync(
          `DELETE FROM transactions WHERE id IN (${ids.map(() => '?').join(',')})`,
          ids
        );
      } else {
        await db.runAsync("DELETE FROM transactions WHERE id = ?", [selectedIdToDelete]);
      }
      setDeleteModalVisible(false); setSelectedIdToDelete(null); fetchTransactionsAndReport();
    }
  };
  
  const formatRupiah = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n);

  const formatInputTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  const periodLabel = filterMonth ? getMonthName(filterMonth) : 'Semua Waktu';
  const selisihBulanIni = report.income - report.expense;

  return (
    <View className="flex-1 bg-slate-950">
      
      {/* HEADER */}
      <View className="p-5 pt-16 bg-slate-900 rounded-b-3xl shadow-lg shadow-black/50 z-10">
         <Text className="text-2xl font-bold text-white mb-4">Laporan & Histori</Text>

         {/* KARTU LAPORAN BULANAN */}
         <View className="bg-slate-800 p-4 rounded-xl border border-slate-700">
            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-white font-bold text-base">{periodLabel}</Text>
              <TouchableOpacity onPress={() => setFilterModalVisible(true)} className="bg-blue-600 px-3 py-1 rounded-lg">
                <Text className="text-white text-xs font-bold">Atur Filter</Text>
              </TouchableOpacity>
            </View>
            
            <View className="flex-row justify-between">
              <View>
                <Text className="text-slate-400 text-xs">Pemasukan</Text>
                <Text className="text-emerald-400 font-bold text-base">+{formatRupiah(report.income)}</Text>
              </View>
              <View className="items-end">
                <Text className="text-slate-400 text-xs">Pengeluaran</Text>
                <Text className="text-rose-400 font-bold text-base">-{formatRupiah(report.expense)}</Text>
              </View>
            </View>

            {/* GARIS PEMISAH & TOTAL BERSIH */}
            <View className="pt-3 border-t border-slate-700 flex-row justify-between items-center">
               <Text className="text-slate-300 text-xs font-bold">Total Bersih</Text>
               <Text className={`font-bold text-lg ${selisihBulanIni >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {selisihBulanIni > 0 ? '+' : ''}{formatRupiah(selisihBulanIni)}
               </Text>
            </View>
         </View>
      </View>

      {/* INDIKATOR FILTER AKTIF */}
      {(filterMonth === null || filterCategoryId !== null || filterAccountId !== null) && (
        <View className="px-5 pt-4 flex-row flex-wrap gap-2">
          {filterMonth === null && (
            <View className="bg-emerald-900/50 px-2 py-1 rounded border border-emerald-700"><Text className="text-emerald-300 text-xs">Semua Waktu</Text></View>
          )}
          {filterCategoryId !== null && (
            <View className="bg-blue-900/50 px-2 py-1 rounded border border-blue-700"><Text className="text-blue-300 text-xs">Kategori Difilter</Text></View>
          )}
          {filterAccountId !== null && (
            <View className="bg-purple-900/50 px-2 py-1 rounded border border-purple-700"><Text className="text-purple-300 text-xs">Dompet Difilter</Text></View>
          )}
        </View>
      )}

      {/* LIST TRANSAKSI */}
      <FlatList
        data={transactions}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={{paddingBottom: 50, paddingTop: 16}}
        ListHeaderComponent={
          <Text className="text-[11px] text-slate-500 px-5 pb-3">Ketuk transaksi untuk edit, tahan untuk hapus.</Text>
        }
        renderItem={({ item }) => (
          <TouchableOpacity 
            onPress={() => openEditTransaction(item)}
            onLongPress={() => confirmDelete(item.id)} 
            className="bg-slate-900 p-4 mx-5 mb-3 rounded-xl flex-row justify-between items-center border border-slate-800"
          >
            <View className="flex-1">
                <Text className="font-bold text-base text-slate-200 mb-1">{item.description}</Text>
                <View className="flex-row items-center">
                  {/* JIKA CATEGORY NULL (KOSONG), TAMPILKAN LABEL 'Transfer' WARNA UNGU */}
                  <Text className={`text-xs px-2 py-1 rounded mr-2 font-bold ${item.category ? 'bg-slate-800 text-slate-400' : 'bg-purple-900/50 text-purple-300 border border-purple-800'}`}>
                    {item.category ? item.category : 'Transfer'}
                  </Text>
                  <Text className="text-xs text-slate-500">{item.account}</Text>
                </View>
                <Text className="text-[10px] text-slate-600 mt-1">
                  {new Date(item.date).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} • {formatInputTime(item.date)}
                </Text>
            </View>
            <Text className={`font-bold text-base ${item.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {item.type === 'income' ? '+' : '-'}{formatRupiah(item.amount)}
            </Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View className="items-center justify-center mt-10">
            <Text className="text-slate-600 text-base font-bold">Tidak ada transaksi</Text>
          </View>
        }
      />

      {/* MODAL FILTER GANDA */}
      <Modal visible={filterModalVisible} animationType="slide" transparent>
        <View className="flex-1 justify-end bg-black/80">
            <View className="bg-slate-900 rounded-t-3xl p-6 min-h-[60%]">
                <Text className="text-xl font-bold mb-6 text-center text-white">Atur Laporan & Filter</Text>

                {/* 1. Filter Bulan */}
                <Text className="font-bold text-slate-400 mb-2">Pilih Bulan:</Text>
                <View className="flex-row justify-between items-center bg-slate-800 p-2 rounded-xl mb-2">
                  <TouchableOpacity disabled={filterMonth === null} onPress={() => changeMonth(-1)} className={`p-2 px-4 bg-slate-700 rounded-lg ${filterMonth === null ? 'opacity-30' : ''}`}><Text className="text-white font-bold">{'<'}</Text></TouchableOpacity>
                  <Text className="text-white font-bold text-base">{periodLabel}</Text>
                  <TouchableOpacity disabled={filterMonth === null} onPress={() => changeMonth(1)} className={`p-2 px-4 bg-slate-700 rounded-lg ${filterMonth === null ? 'opacity-30' : ''}`}><Text className="text-white font-bold">{'>'}</Text></TouchableOpacity>
                </View>
                <TouchableOpacity
                  onPress={() => setFilterMonth(filterMonth === null ? getCurrentMonth() : null)}
                  className={`p-3 rounded-xl mb-6 border items-center ${filterMonth === null ? 'bg-blue-600 border-blue-600' : 'bg-slate-800 border-slate-700'}`}
                >
                  <Text className={filterMonth === null ? 'text-white font-bold text-sm' : 'text-slate-300 text-sm'}>
                    {filterMonth === null ? '✓ Menampilkan Semua Waktu' : 'Tampilkan Semua Waktu'}
                  </Text>
                </TouchableOpacity>

                {/* 2. Filter Kategori */}
                <Text className="font-bold text-slate-400 mb-2">Pilih Kategori:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4 h-14">
                  <TouchableOpacity onPress={() => setFilterCategoryId(null)} className={`px-4 my-1 rounded-full mr-2 border justify-center ${filterCategoryId === null ? 'bg-blue-600 border-blue-600' : 'bg-slate-800 border-slate-700'}`}>
                      <Text className={filterCategoryId === null ? 'text-white' : 'text-slate-300'}>Semua</Text>
                  </TouchableOpacity>
                  {categories.map(cat => (
                      <TouchableOpacity key={cat.id} onPress={() => setFilterCategoryId(cat.id)} className={`px-4 my-1 rounded-full mr-2 border justify-center ${filterCategoryId === cat.id ? 'bg-blue-600 border-blue-600' : 'bg-slate-800 border-slate-700'}`}>
                          <Text className={filterCategoryId === cat.id ? 'text-white' : 'text-slate-300'}>{cat.name}</Text>
                      </TouchableOpacity>
                  ))}
                </ScrollView>

                {/* 3. Filter Dompet */}
                <Text className="font-bold text-slate-400 mb-2">Pilih Dompet:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4 h-14">
                  <TouchableOpacity onPress={() => setFilterAccountId(null)} className={`px-4 my-1 rounded-full mr-2 border justify-center ${filterAccountId === null ? 'bg-purple-600 border-purple-600' : 'bg-slate-800 border-slate-700'}`}>
                      <Text className={filterAccountId === null ? 'text-white' : 'text-slate-300'}>Semua</Text>
                  </TouchableOpacity>
                  {accounts.map(acc => (
                      <TouchableOpacity key={acc.id} onPress={() => setFilterAccountId(acc.id)} className={`px-4 my-1 rounded-full mr-2 border justify-center ${filterAccountId === acc.id ? 'bg-purple-600 border-purple-600' : 'bg-slate-800 border-slate-700'}`}>
                          <Text className={filterAccountId === acc.id ? 'text-white' : 'text-slate-300'}>{acc.name}</Text>
                      </TouchableOpacity>
                  ))}
                </ScrollView>

                {/* Tombol Aksi */}
                <View className="flex-row gap-4 mt-auto mb-4">
                  <TouchableOpacity onPress={() => { setFilterCategoryId(null); setFilterAccountId(null); setFilterMonth(getCurrentMonth()); }} className="p-4 flex-1 items-center bg-slate-800 rounded-xl">
                      <Text className="text-slate-300">Reset Filter</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setFilterModalVisible(false)} className="p-4 flex-1 items-center bg-blue-600 rounded-xl">
                      <Text className="text-white font-bold">Terapkan</Text>
                  </TouchableOpacity>
                </View>
            </View>
        </View>
      </Modal>

      {/* MODAL EDIT TRANSAKSI */}
      <Modal visible={editModalVisible} animationType="slide" transparent>
        <View className="flex-1 justify-end bg-black/80">
          <View className="bg-slate-900 rounded-t-3xl p-6 h-[90%]">
            <Text className="text-xl font-bold mb-4 text-center text-white">Edit Transaksi</Text>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Tipe Transaksi */}
              <Text className="mb-2 font-bold text-slate-400">Tipe Transaksi:</Text>
              <View className="flex-row gap-2 mb-4">
                {([
                  { key: 'income', label: 'Pemasukan', activeClass: 'bg-emerald-600 border-emerald-600' },
                  { key: 'expense', label: 'Pengeluaran', activeClass: 'bg-rose-600 border-rose-600' },
                  { key: 'transfer', label: 'Transfer', activeClass: 'bg-purple-600 border-purple-600' },
                ] as const).map(option => (
                  <TouchableOpacity
                    key={option.key}
                    onPress={() => {
                      setEditType(option.key);
                      if (option.key === 'transfer' && !editAccountId2 && accounts.length > 1) {
                        const otherAccount = accounts.find(acc => acc.id !== editAccountId);
                        if (otherAccount) setEditAccountId2(otherAccount.id);
                      }
                    }}
                    className={`flex-1 p-3 rounded-xl items-center border ${editType === option.key ? option.activeClass : 'bg-slate-800 border-slate-700'}`}
                  >
                    <Text className={`text-xs font-bold ${editType === option.key ? 'text-white' : 'text-slate-300'}`}>{option.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Jumlah */}
              <Text className="mb-2 font-bold text-slate-400">Jumlah (Rp):</Text>
              <TextInput
                placeholder="Jumlah (Rp)"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className="bg-slate-800 text-white p-4 rounded-xl mb-4 text-lg border border-slate-700"
                value={editAmount}
                onChangeText={handleEditAmountChange}
              />

              {/* Keterangan */}
              <Text className="mb-2 font-bold text-slate-400">Keterangan:</Text>
              <TextInput
                placeholder={editType === 'transfer' ? 'Catatan (Opsional)' : 'Keterangan'}
                placeholderTextColor="#64748b"
                className="bg-slate-800 text-white p-4 rounded-xl mb-4 text-lg border border-slate-700"
                value={editDescription}
                onChangeText={setEditDescription}
              />

              {editType === 'transfer' ? (
                <>
                  <Text className="mb-2 font-bold text-slate-400">Dari Dompet (Sumber):</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
                    {accounts.map(acc => (
                      <TouchableOpacity
                        key={acc.id}
                        onPress={() => setEditAccountId(acc.id)}
                        className={`px-4 py-3 rounded-full mr-2 border self-start ${editAccountId === acc.id ? 'bg-blue-600 border-blue-600' : 'bg-slate-800 border-slate-700'}`}
                      >
                        <Text className={editAccountId === acc.id ? 'text-white' : 'text-slate-300'}>{acc.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <Text className="mb-2 font-bold text-slate-400">Ke Dompet (Tujuan):</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
                    {accounts.map(acc => (
                      <TouchableOpacity
                        key={acc.id}
                        onPress={() => setEditAccountId2(acc.id)}
                        className={`px-4 py-3 rounded-full mr-2 border self-start ${editAccountId2 === acc.id ? 'bg-purple-600 border-purple-600' : 'bg-slate-800 border-slate-700'}`}
                      >
                        <Text className={editAccountId2 === acc.id ? 'text-white' : 'text-slate-300'}>{acc.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              ) : (
                <>
                  <Text className="mb-2 font-bold text-slate-400">Pilih Kategori:</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
                    {categories.map(cat => (
                      <TouchableOpacity
                        key={cat.id}
                        onPress={() => setEditCategoryId(cat.id)}
                        className={`px-4 py-3 rounded-full mr-2 border self-start ${editCategoryId === cat.id ? 'bg-blue-600 border-blue-600' : 'bg-slate-800 border-slate-700'}`}
                      >
                        <Text className={`text-sm ${editCategoryId === cat.id ? 'text-white' : 'text-slate-300'}`}>{cat.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <Text className="mb-2 font-bold text-slate-400">Pilih Dompet:</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
                    {accounts.map(acc => (
                      <TouchableOpacity
                        key={acc.id}
                        onPress={() => setEditAccountId(acc.id)}
                        className={`px-4 py-3 rounded-full mr-2 border self-start ${editAccountId === acc.id ? 'bg-purple-600 border-purple-600' : 'bg-slate-800 border-slate-700'}`}
                      >
                        <Text className={`text-sm ${editAccountId === acc.id ? 'text-white' : 'text-slate-300'}`}>{acc.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              )}

              {/* Tanggal */}
              <Text className="mb-2 font-bold text-slate-400">Tanggal:</Text>
              <View className="flex-row justify-between items-center bg-slate-800 p-2 rounded-xl mb-4 border border-slate-700">
                <TouchableOpacity onPress={() => adjustEditDate(-1)} className="p-2 px-4 bg-slate-700 rounded-lg">
                  <Text className="text-white font-bold">-</Text>
                </TouchableOpacity>
                <Text className="text-white font-bold text-sm flex-1 text-center mx-2">{formatEditDate(editDateStr)}</Text>
                <TouchableOpacity onPress={() => adjustEditDate(1)} className="p-2 px-4 bg-slate-700 rounded-lg">
                  <Text className="text-white font-bold">+</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => setEditDateStr(toLocalDateString(new Date()))}
                className="self-center mb-4 px-4 py-2 rounded-lg bg-slate-800 border border-slate-700"
              >
                <Text className="text-blue-400 text-xs font-bold">Set Tanggal ke Hari Ini</Text>
              </TouchableOpacity>

              {/* Jam */}
              <Text className="mb-2 font-bold text-slate-400">Jam Transaksi:</Text>
              <View className="mb-4">
                <TimePicker
                  hour={editHour}
                  minute={editMinute}
                  onChange={(hour, minute) => {
                    setEditHour(hour);
                    setEditMinute(minute);
                  }}
                  minuteStep={1}
                  onNow={() => {
                    const now = new Date();
                    setEditDateStr(toLocalDateString(now));
                    setEditHour(now.getHours());
                    setEditMinute(now.getMinutes());
                  }}
                />
              </View>
            </ScrollView>

            <View className="flex-row gap-3 mt-4">
              <TouchableOpacity onPress={closeEditModal} className="flex-1 p-3 rounded-xl bg-slate-800 items-center">
                <Text className="text-slate-300 font-bold">Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={saveEditTransaction} className="flex-1 p-3 rounded-xl bg-blue-600 items-center">
                <Text className="text-white font-bold">Simpan</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (!editingTransaction) return;
                const id = editingTransaction.id;
                closeEditModal();
                confirmDelete(id);
              }}
              className="mt-3 p-3 rounded-xl bg-rose-900/40 border border-rose-900 items-center"
            >
              <Text className="text-rose-400 font-bold text-sm">Hapus Transaksi</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* MODAL KONFIRMASI HAPUS */}
      <Modal visible={deleteModalVisible} animationType="fade" transparent>
        <View className="flex-1 justify-center items-center bg-black/80">
            <View className="w-[80%] bg-slate-900 p-6 rounded-2xl items-center border border-slate-800 shadow-xl">
                <Text className="text-xl font-bold text-white mb-2">Hapus Transaksi?</Text>
                <Text className="text-slate-400 text-center mb-6">Data yang dihapus tidak bisa dikembalikan.</Text>
                <View className="flex-row gap-4 w-full">
                    <TouchableOpacity onPress={() => setDeleteModalVisible(false)} className="flex-1 bg-slate-800 p-3 rounded-xl items-center"><Text className="text-slate-300 font-bold">Batal</Text></TouchableOpacity>
                    <TouchableOpacity onPress={executeDelete} className="flex-1 bg-rose-600 p-3 rounded-xl items-center"><Text className="text-white font-bold">Hapus</Text></TouchableOpacity>
                </View>
            </View>
        </View>
      </Modal>

    </View>
  );
}