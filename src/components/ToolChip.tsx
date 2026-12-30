import React from 'react'
import { Text, TouchableOpacity, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { COLORS, FONTS } from '../theme'

// 입력창 아래쪽 버튼 (날짜·사진·지역 등). 값이 들어가면 색이 채워진다
export default function ToolChip({ icon, label, active, soft, deep, onPress, onClear }: {
  icon: React.ComponentProps<typeof Ionicons>['name']
  label: string
  active?: boolean
  soft: string
  deep: string
  onPress: () => void
  onClear?: () => void // 있으면 값이 들어갔을 때 X로 지울 수 있다
}) {
  const color = active ? deep : COLORS.body
  return (
    <TouchableOpacity style={[styles.chip, active && { backgroundColor: soft }]} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name={icon} size={17} color={color} />
      <Text style={[styles.label, { color }]} numberOfLines={1}>{label}</Text>
      {active && onClear && (
        <TouchableOpacity onPress={onClear} hitSlop={10} accessibilityLabel={`${label} 지우기`}>
          <Ionicons name="close" size={14} color={color} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 190,
    height: 36, borderRadius: 11, paddingHorizontal: 11, backgroundColor: COLORS.field,
  },
  label: { fontFamily: FONTS.semi, fontSize: 14, flexShrink: 1 },
})
