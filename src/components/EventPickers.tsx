import React, { useState, useEffect } from 'react'
import {
  View, Text, TouchableOpacity, Pressable, StyleSheet, TextInput,
  FlatList, Platform, StatusBar, Dimensions, Modal
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useFavoriteRegionsStore } from '../store'
import { FONT_HEADING } from '../theme'
import { DATE_CAT_EMOJI } from './EventDetail'
import { shortRange } from '../lib/eventDates'
import { PROVINCES, getRegionsByProvince, getRegionByCode, REGIONS } from '../data/regions'
import type { Region } from '../data/regions'
import type { DateIdea } from '../types'

// 일정에 쓰는 선택 창: 날짜 / 지역 / 버킷리스트
// 일정 상세(app/event/[id].tsx)와 캘린더 입력창(EventComposeSheet)이 같이 쓴다

const { width: SCREEN_W } = Dimensions.get('window')
const TOP_PAD = Platform.OS === 'ios' ? 56 : (StatusBar.currentHeight ?? 0) + 12

const WEEKDAYS_SHORT = ['일', '월', '화', '수', '목', '금', '토']

function buildMonthDays(year: number, month: number) {
  const first = new Date(year, month - 1, 1).getDay()
  const total = new Date(year, month, 0).getDate()
  const days: { day: number; dateStr: string; empty: boolean }[] = []
  for (let i = 0; i < first; i++) days.push({ day: 0, dateStr: '', empty: true })
  for (let d = 1; d <= total; d++) {
    const mm = String(month).padStart(2, '0')
    const dd = String(d).padStart(2, '0')
    days.push({ day: d, dateStr: `${year}-${mm}-${dd}`, empty: false })
  }
  while (days.length % 7 !== 0) days.push({ day: 0, dateStr: '', empty: true })
  return days
}

// onSelectRange가 있으면 시작일과 종료일을 고르고 "완료"를 누른다. 없으면 날짜 하나를 누르는 즉시 정해진다
export function DatePickerModal({ visible, value, end, primary, onClose, onSelect, onSelectRange }: {
  visible: boolean; value: string; end?: string; primary: string; onClose: () => void
  onSelect?: (d: string) => void
  onSelectRange?: (start: string, end: string) => void
}) {
  const [range, setRange] = useState({ from: value, to: end ?? value })
  const [picking, setPicking] = useState<'from' | 'to'>('from')
  const { from, to } = onSelectRange ? range : { from: value, to: value }

  const pressDay = (d: string) => {
    if (!onSelectRange) { onSelect?.(d); return }
    // 시작일을 바꿔도 여러 날로 잡아둔 종료일은 유지한다. 하루짜리였으면 같이 옮긴다
    if (picking === 'from') setRange({ from: d, to: from === to || to < d ? d : to })
    // 시작일보다 앞을 누르면 그날부터 다시 잡는다
    else setRange({ from: d < from ? d : from, to: d })
    setPicking('to')
  }
  const [year, setYear] = useState(() => parseInt(value.slice(0, 4)))
  const [month, setMonth] = useState(() => parseInt(value.slice(5, 7)))
  useEffect(() => {
    if (visible) {
      setYear(parseInt(value.slice(0, 4)))
      setMonth(parseInt(value.slice(5, 7)))
      setRange({ from: value, to: end ?? value })
      setPicking('from')
    }
  }, [visible, value, end])

  const days = buildMonthDays(year, month)
  const numWeeks = Math.ceil(days.length / 7)

  const prevMonth = () => {
    if (month === 1) { setYear(y => y - 1); setMonth(12) }
    else setMonth(m => m - 1)
  }
  const nextMonth = () => {
    if (month === 12) { setYear(y => y + 1); setMonth(1) }
    else setMonth(m => m + 1)
  }

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={dpStyles.overlay} onPress={onClose}>
        <Pressable style={dpStyles.sheet} onPress={e => e.stopPropagation()}>
          {onSelectRange && (
            <View style={dpStyles.rangeRow}>
              {([['from', '시작', from], ['to', '종료', to]] as const).map(([key, label, d]) => (
                <TouchableOpacity
                  key={key}
                  style={[dpStyles.rangeBox, picking === key && { borderColor: primary }]}
                  onPress={() => { setPicking(key); setYear(parseInt(d.slice(0, 4))); setMonth(parseInt(d.slice(5, 7))) }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: picking === key }}
                >
                  <Text style={dpStyles.rangeLabel}>{label}</Text>
                  <Text style={dpStyles.rangeDate}>{shortRange(d, d)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <View style={dpStyles.header}>
            <TouchableOpacity style={dpStyles.navBtn} onPress={prevMonth}>
              <Text style={[dpStyles.navArrow, { color: primary }]}>‹</Text>
            </TouchableOpacity>
            <Text style={dpStyles.monthLabel}>{year}년 {month}월</Text>
            <TouchableOpacity style={dpStyles.navBtn} onPress={nextMonth}>
              <Text style={[dpStyles.navArrow, { color: primary }]}>›</Text>
            </TouchableOpacity>
          </View>
          <View style={dpStyles.weekRow}>
            {WEEKDAYS_SHORT.map((d, i) => (
              <Text key={d} style={[dpStyles.weekday, i === 0 && { color: '#FF6B6B' }, i === 6 && { color: '#74B9FF' }]}>{d}</Text>
            ))}
          </View>
          {Array.from({ length: numWeeks }, (_, wi) => (
            <View key={wi} style={dpStyles.weekRow}>
              {days.slice(wi * 7, wi * 7 + 7).map((day, di) => (
                <TouchableOpacity
                  key={di}
                  style={dpStyles.dayCell}
                  onPress={() => !day.empty && pressDay(day.dateStr)}
                  disabled={day.empty}
                >
                  {!day.empty && from < to && from <= day.dateStr && day.dateStr <= to && (
                    <View style={[dpStyles.between, { backgroundColor: primary + '22' },
                      day.dateStr === from && { left: '50%' }, day.dateStr === to && { right: '50%' }]} />
                  )}
                  {!day.empty && (
                    <View style={[dpStyles.dayCircle, (day.dateStr === from || day.dateStr === to) && { backgroundColor: primary }]}>
                      <Text style={[dpStyles.dayNum,
                        di === 0 && { color: '#FF6B6B' }, di === 6 && { color: '#74B9FF' },
                        (day.dateStr === from || day.dateStr === to) && { color: '#fff' },
                      ]}>{day.day}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          ))}
          {onSelectRange && (
            <TouchableOpacity style={[dpStyles.done, { backgroundColor: primary }]} onPress={() => onSelectRange(from, to)} accessibilityRole="button">
              <Text style={dpStyles.doneText}>완료</Text>
            </TouchableOpacity>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const dpStyles = StyleSheet.create({
  rangeRow: { flexDirection: 'row', gap: 8, marginBottom: 12, paddingHorizontal: 4 },
  rangeBox: { flex: 1, borderRadius: 13, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: '#F6F3F4', paddingVertical: 9, paddingHorizontal: 13 },
  rangeLabel: { fontFamily: FONT_HEADING, fontSize: 12, color: '#999' },
  rangeDate: { fontFamily: FONT_HEADING, fontSize: 15, color: '#222', marginTop: 2 },
  between: { position: 'absolute', top: 3, bottom: 3, left: 0, right: 0 },
  done: { height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 12, marginHorizontal: 4 },
  doneText: { fontFamily: FONT_HEADING, fontSize: 15, color: '#fff' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' },
  sheet: { backgroundColor: '#fff', borderRadius: 20, paddingVertical: 16, paddingHorizontal: 12, width: SCREEN_W - 48 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  navBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  navArrow: { fontFamily: FONT_HEADING, fontSize: 26 },
  monthLabel: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#111' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontFamily: FONT_HEADING, fontSize: 15, fontWeight: '700', color: '#bbb', paddingBottom: 6 },
  dayCell: { flex: 1, alignItems: 'center', paddingVertical: 3 },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayNum: { fontFamily: FONT_HEADING, fontSize: 14, color: '#222' },
})

function RegionRow({ label, selected, primary, favorite, onPress, onToggleFavorite }: {
  label: string; selected: boolean; primary: string; favorite: boolean
  onPress: () => void; onToggleFavorite: () => void
}) {
  return (
    <TouchableOpacity style={[rpStyles.row, selected && { backgroundColor: primary + '18' }]} onPress={onPress}>
      <Text style={[rpStyles.rowText, selected && { color: primary, fontWeight: '700' }]} numberOfLines={1}>{label}</Text>
      <View style={rpStyles.rowRight}>
        {selected && <Text style={[rpStyles.check, { color: primary }]}>✓</Text>}
        <TouchableOpacity hitSlop={10} onPress={onToggleFavorite} style={rpStyles.starBtn}>
          <Ionicons name={favorite ? 'star' : 'star-outline'} size={19} color={favorite ? '#FFC94D' : '#ccc'} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  )
}

export function RegionPickerModal({ visible, value, primary, onClose, onSelect }: {
  visible: boolean; value: string | null; primary: string
  onClose: () => void; onSelect: (code: string | null) => void
}) {
  const [step, setStep] = useState<'province' | 'city'>('province')
  const [province, setProvince] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const favoriteCodes = useFavoriteRegionsStore(s => s.codes)
  const toggleFavorite = useFavoriteRegionsStore(s => s.toggleFavorite)

  useEffect(() => {
    if (!visible) return
    setSearch('')
    const current = getRegionByCode(value)
    if (current) {
      setProvince(current.province)
      setStep('city')
    } else {
      setProvince(null)
      setStep('province')
    }
  }, [visible, value])

  const cities = province ? getRegionsByProvince(province) : []
  const searchTrimmed = search.trim()
  const searchResults = searchTrimmed
    ? REGIONS.filter(r => r.name.includes(searchTrimmed) || r.fullName.includes(searchTrimmed))
    : []
  const favoriteRegions = favoriteCodes
    .map(code => getRegionByCode(code))
    .filter((r): r is Region => !!r)

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[rpStyles.wrap, { paddingTop: TOP_PAD }]}>
        <View style={rpStyles.header}>
          {step === 'city' && !searchTrimmed ? (
            <TouchableOpacity onPress={() => setStep('province')} style={rpStyles.headerBtn}>
              <Text style={rpStyles.headerBtnText}>‹ 뒤로</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={onClose} style={rpStyles.headerBtn}>
              <Text style={rpStyles.headerBtnText}>취소</Text>
            </TouchableOpacity>
          )}
          <Text style={rpStyles.title}>{step === 'province' ? '시/도 선택' : province}</Text>
          <TouchableOpacity onPress={() => onSelect(null)} style={rpStyles.headerBtn}>
            <Text style={[rpStyles.headerBtnText, { textAlign: 'right' }]}>선택 안함</Text>
          </TouchableOpacity>
        </View>

        <View style={rpStyles.searchWrap}>
          <TextInput
            style={rpStyles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="지역 검색 (예: 강남구)"
            placeholderTextColor="#bbb"
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>

        {searchTrimmed ? (
          <FlatList
            data={searchResults}
            keyExtractor={r => r.code}
            contentContainerStyle={rpStyles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={rpStyles.emptyText}>검색 결과가 없어요</Text>}
            renderItem={({ item }) => (
              <RegionRow
                label={item.fullName}
                selected={item.code === value}
                primary={primary}
                favorite={favoriteCodes.includes(item.code)}
                onPress={() => onSelect(item.code)}
                onToggleFavorite={() => toggleFavorite(item.code)}
              />
            )}
          />
        ) : step === 'province' ? (
          <FlatList
            data={PROVINCES}
            keyExtractor={p => p}
            contentContainerStyle={rpStyles.list}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={favoriteRegions.length > 0 ? (
              <View style={rpStyles.favSection}>
                <Text style={rpStyles.sectionLabel}>즐겨찾기</Text>
                {favoriteRegions.map(item => (
                  <RegionRow
                    key={item.code}
                    label={item.fullName}
                    selected={item.code === value}
                    primary={primary}
                    favorite
                    onPress={() => onSelect(item.code)}
                    onToggleFavorite={() => toggleFavorite(item.code)}
                  />
                ))}
                <Text style={[rpStyles.sectionLabel, { marginTop: 14 }]}>시/도</Text>
              </View>
            ) : null}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={rpStyles.row}
                onPress={() => { setProvince(item); setStep('city') }}
              >
                <Text style={rpStyles.rowText}>{item}</Text>
                <Text style={rpStyles.chevron}>›</Text>
              </TouchableOpacity>
            )}
          />
        ) : (
          <FlatList
            data={cities}
            keyExtractor={r => r.code}
            contentContainerStyle={rpStyles.list}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <RegionRow
                label={item.name}
                selected={item.code === value}
                primary={primary}
                favorite={favoriteCodes.includes(item.code)}
                onPress={() => onSelect(item.code)}
                onToggleFavorite={() => toggleFavorite(item.code)}
              />
            )}
          />
        )}
      </View>
    </Modal>
  )
}

const rpStyles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingBottom: 14,
    borderBottomWidth: 1, borderColor: '#f0f0f0',
  },
  headerBtn: { minWidth: 64, paddingHorizontal: 4, paddingVertical: 4 },
  headerBtnText: { fontFamily: FONT_HEADING, fontSize: 15, color: '#888' },
  title: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#222' },
  searchWrap: { paddingHorizontal: 16, paddingTop: 12 },
  searchInput: {
    fontFamily: FONT_HEADING, fontSize: 15, color: '#222',
    backgroundColor: '#fafafa', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12,
  },
  emptyText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#bbb', textAlign: 'center', marginTop: 24 },
  list: { padding: 16, gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fafafa', borderRadius: 14, padding: 16,
  },
  rowText: { flex: 1, fontFamily: FONT_HEADING, fontSize: 15, color: '#333', marginRight: 8 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chevron: { fontFamily: FONT_HEADING, fontSize: 20, color: '#ccc' },
  check: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700' },
  starBtn: { padding: 2 },
  favSection: { gap: 8, marginBottom: 14 },
  sectionLabel: { fontFamily: FONT_HEADING, fontSize: 13, fontWeight: '700', color: '#bbb', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
})

export function IdeaPickerModal({ visible, ideas, onClose, onSelect }: {
  visible: boolean; ideas: DateIdea[]
  onClose: () => void; onSelect: (idea: DateIdea) => void
}) {
  const insets = useSafeAreaInsets()
  const [search, setSearch] = useState('')
  const close = () => { setSearch(''); onClose() }

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={() => { close() }}>
      <View style={[styles.pickerWrap, { paddingTop: insets.top }]}>
        <View style={styles.pickerHeader}>
          <TouchableOpacity onPress={() => { close() }}>
            <Text style={styles.pickerCancel}>취소</Text>
          </TouchableOpacity>
          <Text style={styles.pickerTitle}>버킷리스트</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.pickerSearchWrap}>
          <TextInput
            style={styles.pickerSearch}
            placeholder="검색..."
            placeholderTextColor="#bbb"
            value={search}
            onChangeText={setSearch}
            clearButtonMode="while-editing"
          />
        </View>
        <FlatList
          data={ideas.filter(i => i.title.includes(search) || (i.location ?? '').includes(search))}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.pickerList}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={styles.pickerEmpty}>버킷리스트가 없어요{'\n'}먼저 버킷리스트 탭에서 추가해보세요 💭</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.pickerItem}
              onPress={() => { setSearch(''); onSelect(item) }}
            >
              <Text style={styles.pickerItemEmoji}>{DATE_CAT_EMOJI[item.category]}</Text>
              <View style={styles.pickerItemBody}>
                <Text style={styles.pickerItemTitle}>{item.title}</Text>
                {item.location ? <Text style={styles.pickerItemSub}>📍 {item.location}</Text> : null}
              </View>
              {item.status === 'completed'
                ? <Text style={styles.pickerDoneBadge}>완료</Text>
                : <Text style={styles.pickerChevron}>›</Text>
              }
            </TouchableOpacity>
          )}
        />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  pickerWrap: { flex: 1, backgroundColor: '#fff' },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderColor: '#f0f0f0' },
  pickerSearchWrap: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: '#f5f5f5' },
  pickerSearch: { fontFamily: FONT_HEADING, fontSize: 15, backgroundColor: '#f7f7f7', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, color: '#333' },
  pickerCancel: { fontFamily: FONT_HEADING, fontSize: 16, color: '#888', minWidth: 40 },
  pickerTitle: { fontFamily: FONT_HEADING, fontSize: 17, fontWeight: '700', color: '#222' },
  pickerList: { padding: 16, gap: 10 },
  pickerEmpty: { fontFamily: FONT_HEADING, textAlign: 'center', color: '#bbb', marginTop: 60, fontSize: 14, lineHeight: 22 },
  pickerItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 16, gap: 12, borderWidth: 1.5, borderColor: '#f0f0f0' },
  pickerItemEmoji: { fontSize: 24 },
  pickerItemBody: { flex: 1 },
  pickerItemTitle: { fontFamily: FONT_HEADING, fontSize: 15, fontWeight: '600', color: '#333' },
  pickerItemSub: { fontFamily: FONT_HEADING, fontSize: 15, color: '#888', marginTop: 2 },
  pickerChevron: { fontFamily: FONT_HEADING, fontSize: 22, color: '#ccc' },
  pickerDoneBadge: { fontFamily: FONT_HEADING, fontSize: 12, color: '#52c41a', backgroundColor: '#f0fff4', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
})
