import React from 'react'
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { COLORS, FONTS } from '../theme'

export const QUICK_BAR_SPACE = 82 // 목록 마지막 항목이 입력창에 가리지 않게 비워둘 높이

// 화면 아래에 떠 있는 입력창. 누르면 적는 창(또는 검색 창)이 올라온다
export default function QuickBar({ placeholder, color, icon, chip, onPress, onPressChip }: {
  placeholder: string
  color: string
  icon?: React.ComponentProps<typeof Ionicons>['name']
  chip?: { label: string; soft: string; deep: string }
  onPress: () => void
  onPressChip?: () => void
}) {
  return (
    <TouchableOpacity style={styles.bar} onPress={onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={placeholder}>
      {icon
        ? <Ionicons name={icon} size={20} color={COLORS.sub} />
        : <View style={[styles.cursor, { backgroundColor: color }]} />}
      <Text style={styles.placeholder} numberOfLines={1}>{placeholder}</Text>
      {chip && (
        <TouchableOpacity style={[styles.chip, { backgroundColor: chip.soft }]} onPress={onPressChip ?? onPress} hitSlop={6}>
          <Text style={[styles.chipText, { color: chip.deep }]}>{chip.label}</Text>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute', left: 16, right: 16, bottom: 14, height: 54,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingLeft: 18, paddingRight: 10, borderRadius: 18, backgroundColor: '#fff',
    shadowColor: COLORS.ink, shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  cursor: { width: 2, height: 20, borderRadius: 1 },
  placeholder: { flex: 1, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.sub },
  chip: { borderRadius: 11, paddingHorizontal: 12, height: 36, justifyContent: 'center' },
  chipText: { fontFamily: FONTS.bold, fontSize: 14 },
})
