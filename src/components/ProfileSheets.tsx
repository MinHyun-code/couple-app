import React, { useEffect, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { format } from 'date-fns'
import BottomSheet, { SheetHeader } from './BottomSheet'
import { parseDay } from '../lib/calendarTab'
import { coupleApi } from '../lib/api'
import { useAuthStore, useCoupleStore, useThemeStore } from '../store'
import { COLORS, FONTS, THEMES } from '../theme'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
const pad = (n: number) => String(n).padStart(2, '0')

// 상대 별칭 바꾸기 (내 별칭은 상대만 바꿀 수 있다)
export function NicknameSheet({ visible, value, fallback, onClose }: {
  visible: boolean
  value: string | null
  fallback: string // 별칭을 비우면 대신 보이는 이름
  onClose: () => void
}) {
  const { color, deep } = THEMES[useThemeStore(s => s.themeKey)]
  const userId = useAuthStore(s => s.user?.id)
  const updatePartnerNickname = useCoupleStore(s => s.updatePartnerNickname)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (visible) setName(value ?? '') }, [visible])

  const save = async () => {
    if (!userId) return
    setSaving(true)
    try {
      await updatePartnerNickname(userId, name)
      onClose()
    } catch (e: any) {
      Alert.alert('저장하지 못했어요', e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <BottomSheet visible={visible} withKeyboard onClose={onClose}>
      <SheetHeader title="상대 별칭" action="저장" color={deep} busy={saving} onAction={save} />
      <TextInput
        style={styles.name}
        value={name}
        onChangeText={setName}
        placeholder={fallback}
        placeholderTextColor="#A8979F"
        selectionColor={color}
        maxLength={20}
        returnKeyType="done"
        onSubmitEditing={save}
        autoFocus
      />
      <Text style={styles.hint}>내가 부르는 이름이에요. 캘린더 버튼에도 이 이름이 나와요.</Text>
    </BottomSheet>
  )
}

// 사귄 날 바꾸기
export function AnniversarySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { deep } = THEMES[useThemeStore(s => s.themeKey)]
  const couple = useCoupleStore(s => s.couple)
  const [picked, setPicked] = useState<string | null>(null)
  const [month, setMonth] = useState(() => new Date())
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!visible) return
    setPicked(couple?.anniversary ?? null)
    setMonth(couple?.anniversary ? parseDay(couple.anniversary) : new Date())
  }, [visible])

  const y = month.getFullYear(), m = month.getMonth()
  const today = format(new Date(), 'yyyy-MM-dd')
  const blanks = new Date(y, m, 1).getDay()
  const total = new Date(y, m + 1, 0).getDate()
  // 항상 6주로 맞춰서 달마다 창 높이가 바뀌지 않게 한다
  const cells = Array.from({ length: 42 }, (_, i) => (i >= blanks && i < blanks + total ? i - blanks + 1 : null))

  const save = async (value: string | null) => {
    if (!couple) return
    setSaving(true)
    try {
      const updated = await coupleApi.update(couple.id, { anniversary: value })
      useCoupleStore.getState().setCouple({ ...couple, ...updated })
      onClose()
    } catch (e: any) {
      Alert.alert('저장하지 못했어요', e.message)
    } finally {
      setSaving(false)
    }
  }

  const arrow = (icon: 'chevron-back' | 'chevron-forward', months: number, label: string) => (
    <TouchableOpacity style={styles.arrow} onPress={() => setMonth(new Date(y, m + months, 1))} accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={COLORS.sub} />
    </TouchableOpacity>
  )

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <SheetHeader title="우리가 시작한 날" action="저장" color={deep} disabled={!picked} busy={saving} onAction={() => save(picked)} />
      <View style={styles.monthRow}>
        {arrow('chevron-back', -1, '이전 달')}
        <Text style={styles.month}>{y}년 {m + 1}월</Text>
        {arrow('chevron-forward', 1, '다음 달')}
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map(d => <Text key={d} style={[styles.cell, styles.weekday]}>{d}</Text>)}
        {cells.map((day, i) => {
          const date = day && `${y}-${pad(m + 1)}-${pad(day)}`
          const on = !!date && date === picked
          const future = !!date && date > today
          return (
            <TouchableOpacity key={i} style={styles.cell} disabled={!date || future} onPress={() => setPicked(date as string)}>
              {!!day && (
                <View style={[styles.day, on && { backgroundColor: deep }]}>
                  <Text style={[styles.dayText, i % 7 === 0 && { color: deep }, future && styles.dayOff, on && styles.dayOn]}>{day}</Text>
                </View>
              )}
            </TouchableOpacity>
          )
        })}
      </View>
      {!!couple?.anniversary && (
        <TouchableOpacity style={styles.clear} onPress={() => save(null)} disabled={saving} hitSlop={8}>
          <Text style={styles.clearText}>날짜 지우기</Text>
        </TouchableOpacity>
      )}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  name: { fontFamily: FONTS.bold, fontSize: 21, color: COLORS.ink, paddingVertical: 6, paddingHorizontal: 0 },
  hint: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.sub, marginTop: 6, marginBottom: 6 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { fontFamily: FONTS.bold, fontSize: 18, color: COLORS.ink },
  arrow: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekday: { height: 26, textAlign: 'center', fontFamily: FONTS.semi, fontSize: 13, color: COLORS.sub },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: FONTS.semi, fontSize: 16, color: COLORS.ink },
  dayOn: { color: '#fff' },
  dayOff: { color: '#D9CDD2' },
  clear: { alignSelf: 'center', paddingVertical: 8 },
  clearText: { fontFamily: FONTS.semi, fontSize: 14, color: COLORS.sub },
})
