import React, { useState, useCallback } from 'react'
import { View, Text, TouchableOpacity, Pressable, StyleSheet, FlatList, Modal, Alert } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import EventDetail, { CONTENT_PAD } from '../../src/components/EventDetail'
import EventDetailSkeleton from '../../src/components/EventDetailSkeleton'
import { calendarApi } from '../../src/lib/api'
import { useCoupleStore, useThemeStore } from '../../src/store'
import { FONT_HEADING, THEMES } from '../../src/theme'
import type { CalendarEvent, EventCategory } from '../../src/types'

const NEW_EVENT_TYPES: { cat: EventCategory; label: string }[] = [
  { cat: 'date', label: '일정' },
  { cat: 'anniversary', label: '기념일' },
]

// 캘린더에서 날짜를 눌렀을 때: 그날 일정을 상세 화면 모양으로 최근 등록순으로 보여준다
export default function DayScreen() {
  const { date } = useLocalSearchParams<{ date: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const coupleId = useCoupleStore(s => s.couple?.id)
  const primary = THEMES[useThemeStore(s => s.themeKey)].color
  const [events, setEvents] = useState<CalendarEvent[] | null>(null)
  const [catPickerVisible, setCatPickerVisible] = useState(false)

  // 등록·수정하고 돌아왔을 때도 다시 불러온다
  const load = useCallback(async () => {
    if (!coupleId || !date) return
    try {
      setEvents(await calendarApi.getByDate(coupleId, date))
    } catch (e: any) {
      setEvents(prev => prev ?? [])
      Alert.alert('오류', e.message)
    }
  }, [coupleId, date])
  useFocusEffect(useCallback(() => { load() }, [load]))

  const goToCreate = (cat: EventCategory) => {
    setCatPickerVisible(false)
    router.push(`/event/new?date=${date}&category=${cat}` as any)
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={28} color="#222" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{format(new Date(date), 'M월 d일 (E)', { locale: ko })}</Text>
        <TouchableOpacity onPress={() => setCatPickerVisible(true)} style={styles.addBtn} hitSlop={8} accessibilityLabel="일정 추가">
          <Ionicons name="add" size={28} color={primary} />
        </TouchableOpacity>
      </View>

      {events === null ? (
        <EventDetailSkeleton />
      ) : (
        <FlatList
          data={events}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
          ItemSeparatorComponent={() => <View style={styles.divider} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>이 날의 일정이 없어요 💫</Text>
              <TouchableOpacity style={[styles.emptyBtn, { backgroundColor: primary }]} onPress={() => setCatPickerVisible(true)}>
                <Text style={styles.emptyBtnText}>+ 일정 추가</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => (
            <EventDetail
              event={item}
              onEdit={() => router.push(`/event/${item.id}?edit=1` as any)}
              onDeleted={() => setEvents(prev => prev?.filter(e => e.id !== item.id) ?? null)}
            />
          )}
        />
      )}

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
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingBottom: 8, backgroundColor: '#fff',
  },
  backBtn: { padding: 2 },
  addBtn: { padding: 2 },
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
