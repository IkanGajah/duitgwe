import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

interface TimePickerProps {
  hour: number;
  minute: number;
  onChange: (hour: number, minute: number) => void;
  minuteStep?: number;
  onNow?: () => void;
}

export function TimePicker({ hour, minute, onChange, minuteStep = 5, onNow }: TimePickerProps) {
  const changeTime = (deltaMinutes: number) => {
    const totalMinutes = (hour * 60 + minute + deltaMinutes + 1440) % 1440;
    onChange(Math.floor(totalMinutes / 60), totalMinutes % 60);
  };

  return (
    <View className="items-center">
      <View className="flex-row items-center justify-center gap-4">
        <View className="items-center">
          <TouchableOpacity
            onPress={() => changeTime(60)}
            className="bg-slate-800 border border-slate-700 px-5 py-2 rounded-lg"
          >
            <Text className="text-white font-bold">+</Text>
          </TouchableOpacity>
          <Text className="text-white text-2xl font-bold my-2">{String(hour).padStart(2, '0')}</Text>
          <TouchableOpacity
            onPress={() => changeTime(-60)}
            className="bg-slate-800 border border-slate-700 px-5 py-2 rounded-lg"
          >
            <Text className="text-white font-bold">-</Text>
          </TouchableOpacity>
          <Text className="text-slate-500 text-[10px] mt-1">Jam</Text>
        </View>

        <Text className="text-white text-2xl font-bold mb-4">:</Text>

        <View className="items-center">
          <TouchableOpacity
            onPress={() => changeTime(minuteStep)}
            className="bg-slate-800 border border-slate-700 px-5 py-2 rounded-lg"
          >
            <Text className="text-white font-bold">+</Text>
          </TouchableOpacity>
          <Text className="text-white text-2xl font-bold my-2">{String(minute).padStart(2, '0')}</Text>
          <TouchableOpacity
            onPress={() => changeTime(-minuteStep)}
            className="bg-slate-800 border border-slate-700 px-5 py-2 rounded-lg"
          >
            <Text className="text-white font-bold">-</Text>
          </TouchableOpacity>
          <Text className="text-slate-500 text-[10px] mt-1">Menit</Text>
        </View>
      </View>

      {onNow && (
        <TouchableOpacity onPress={onNow} className="mt-3 px-4 py-2 rounded-lg bg-slate-800 border border-slate-700">
          <Text className="text-blue-400 text-xs font-bold">Set ke Sekarang</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
