import React, { useState, useCallback, useEffect } from 'react'
import { View, Text, TouchableOpacity, Pressable, StyleSheet, FlatList, Modal, Dimensions } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import EventDetail, { CONTENT_PAD } from '../../src/components/EventDetail'
import EventDetailSkeleton from '../../src/components/EventDetailSkeleton'
import { calendarApi } from '../../src/lib/api'
import { useAuthStore, useCalendarTabStore, useCoupleStore, useThemeStore, useViewedDateStore } from '../../src/store'
import { calendarColors, FONT_HEADING } from '../../src/theme'
import { inCalendarTab } from '../../src/lib/calendarTab'
import type { CalendarEvent, EventCategory } from '../../src/types'

const NEW_EVENT_TYPES: { cat: EventCategory; label: string }[] = [
  { cat: 'date', label: '일정' },
  { cat: 'anniversary', label: '기념일' },
]

// 좌우로 넘길 수 있는 범위: 누른 날짜 기준 앞뒤 10년
const RANGE = 3650
const PAGES = Array.from({ length: RANGE * 2 + 1 }, (_, i) => i)
const SCREEN_W = Dimensions.get('window').width

// 하루치 일정 (좌우로 넘기는 페이지 하나) — 최근 등록순
function DayPage({ date, primary }: { date: string; primary: string }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const coupleId = useCoupleStore(s => s.couple?.id)
  const userId = useAuthStore(s => s.user?.id)
  const tab = useCalendarTabStore(s => s.tab)
  const [events, setEvents] = useState<CalendarEvent[] | null>(null)
  const [failed, setFailed] = useState(false)

  // 등록·수정하고 돌아왔을 때도 다시 불러온다
  const load = useCallback(async () => {
    if (!coupleId) return
    setFailed(false)
    try {
      const all = await calendarApi.getByDate(coupleId, date)
      setEvents(all.filter(e => inCalendarTab(e, tab, userId)))
    } catch {
      // 앞뒤 날짜도 미리 불러오므로 알림창 대신 페이지 안에 표시 (이미 보이던 일정은 유지)
      setFailed(true)
    }
  }, [coupleId, date, tab, userId])
  useFocusEffect(useCallback(() => { load() }, [load]))

  if (events === null) {
    return (
      <View style={styles.page}>
        {failed ? (
          <View style={styles.center}>
            <Text style={styles.emptyText}>일정을 불러오지 못했어요</Text>
            <TouchableOpacity style={[styles.emptyBtn, { backgroundColor: primary }]} onPress={load}>
              <Text style={styles.emptyBtnText}>다시 시도</Text>
            </TouchableOpacity>
          </View>
        ) : <EventDetailSkeleton />}
      </View>
    )
  }

  return (
    <FlatList
      style={styles.page}
      data={events}
      keyExtractor={item => item.id}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      ItemSeparatorComponent={() => <View style={styles.divider} />}
      ListEmptyComponent={
        <View style={styles.center}>
          <Text style={styles.emptyText}>{tab === 'partner' ? '이 날은 일정이 없어요' : '이 날의 추억을 남겨보세요 💌'}</Text>
        </View>
      }
      renderItem={({ item }) => (
        <EventDetail
          event={item}
          readOnly={tab === 'partner'}
          onEdit={() => router.push(`/event/${item.id}?edit=1` as any)}
          onDeleted={() => setEvents(prev => prev?.filter(e => e.id !== item.id) ?? null)}
        />
      )}
    />
  )
}

// 캘린더에서 날짜를 눌렀을 때: 그날 일정을 상세 화면 모양으로 보여주고, 좌우로 넘기면 이전날/다음날
export default function DayScreen() {
  const { date: startDate } = useLocalSearchParams<{ date: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const tab = useCalendarTabStore(s => s.tab)
  const primary = calendarColors(useThemeStore(s => s.themeKey))[tab].color
  const [index, setIndex] = useState(RANGE)
  const [catPickerVisible, setCatPickerVisible] = useState(false)

  const dateAt = useCallback((i: number) => {
    const [y, m, d] = startDate.split('-').map(Number)
    return format(new Date(y, m - 1, d + i - RANGE), 'yyyy-MM-dd')
  }, [startDate])
  const date = dateAt(index)

  // 뒤로 가면 캘린더가 지금 보고 있는 날짜의 달을 보여주도록 알려둔다
  const setViewedDate = useViewedDateStore(s => s.setViewedDate)
  useEffect(() => { setViewedDate(date) }, [date, setViewedDate])

  const goToCreate = (cat: EventCategory) => {
    setCatPickerVisible(false)
    router.push(`/event/new?date=${date}&category=${cat}${tab === 'me' ? '&owner=me' : ''}` as any)
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={28} color="#222" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{format(new Date(date), 'M월 d일 (E)', { locale: ko })}</Text>
        {/* 상대 캘린더는 보기 전용 */}
        {tab === 'partner' ? <View style={styles.addSpacer} /> : (
          <TouchableOpacity onPress={() => setCatPickerVisible(true)} style={styles.addBtn} hitSlop={8} accessibilityLabel="일정 추가">
            <Ionicons name="add" size={28} color={primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* 사진이 여러 장이면 사진 위에서는 사진이 먼저 넘어간다 (안쪽 가로 스크롤 우선) */}
      <FlatList
        style={styles.flex1}
        data={PAGES}
        keyExtractor={String}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={RANGE}
        getItemLayout={(_, i) => ({ length: SCREEN_W, offset: SCREEN_W * i, index: i })}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        onMomentumScrollEnd={e => setIndex(Math.round(e.nativeEvent.contentOffset.x / SCREEN_W))}
        renderItem={({ item }) => <DayPage date={dateAt(item)} primary={primary} />}
      />

      {/* 추가할 일정 종류 선택 */}
      <Modal visible={catPickerVisible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setCatPickerVisible(false)}>
        <Pressable style={styles.catOverlay} onPress={() => setCatPickerVisible(false)}>
          <Pressable style={styles.catSheet} onPress={e => e.stopPropagation()}>
            <View style={styles.catHandle} />
            <Text style={styles.catTitle}>어떤 일정인가요?</Text>
            {NEW_EVENT_TYPES.map(({ cat, label }) => (
              <TouchableOpacity key={cat} style={styles.catRow} onPress={() => goToCreate(cat)}>
                <Text style={styles.catLabel}>{label}</Text>
                <Text style={styles.catChevron}>›</Text>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  flex1: { flex: 1 },
  // 가로 목록 안이라 flex를 주면 폭이 무시됨 → 폭만 고정 (높이는 자동으로 꽉 참)
  page: { width: SCREEN_W },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingBottom: 8, backgroundColor: '#fff',
  },
  backBtn: { padding: 2 },
  addBtn: { padding: 2 },
  addSpacer: { width: 32 },
  headerTitle: { fontFamily: FONT_HEADING, fontSize: 17, color: '#222' },
  content: { flexGrow: 1, paddingHorizontal: CONTENT_PAD, paddingTop: 8 },
  divider: { height: 8, backgroundColor: '#F6F6F6', marginHorizontal: -CONTENT_PAD, marginVertical: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  emptyText: { fontFamily: FONT_HEADING, fontSize: 15, color: '#bbb' },
  emptyBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20 },
  emptyBtnText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#fff' },

  catOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  catSheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 32 },
  catHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#e0e0e0', alignSelf: 'center', marginTop: 12, marginBottom: 16 },
  catTitle: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#222', paddingHorizontal: 24, marginBottom: 8 },
  catRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 16, gap: 14 },
  catLabel: { fontFamily: FONT_HEADING, fontSize: 16, color: '#333', flex: 1 },
  catChevron: { fontFamily: FONT_HEADING, fontSize: 22, color: '#ccc' },
})
