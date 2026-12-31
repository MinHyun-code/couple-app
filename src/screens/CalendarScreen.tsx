import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from 'react'
import {
  View, Text, TouchableOpacity, Pressable, StyleSheet, ScrollView,
  LayoutChangeEvent, Dimensions, ActivityIndicator, Modal
} from 'react-native'
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Image } from 'expo-image'
import { useRouter, useFocusEffect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { format } from 'date-fns'
import { Ionicons } from '@expo/vector-icons'
import DefaultAvatar from '../components/DefaultAvatar'
import EventComposeSheet from '../components/EventComposeSheet'
import PersonalDaySheet from '../components/PersonalDaySheet'
import QuickBar, { QUICK_BAR_SPACE } from '../components/QuickBar'
import MonthGrid, { DAY_CELL_PAD_TOP, MonthNumbers, weeksInMonth } from '../components/MonthGrid'
import { calendarApi } from '../lib/api'
import { coupleNames, inCalendarTab, parseDay } from '../lib/calendarTab'
import { coversDay } from '../lib/eventDates'
import { daysTogether, nextMilestone } from '../lib/anniversary'
import { useAuthStore, useCalendarTabStore, useCoupleStore, useThemeStore, useViewedDateStore } from '../store'
import type { CalendarEvent, User } from '../types'
import { calendarColors, COLORS, FONTS, THEMES, type CalendarTab, type TabColors } from '../theme'

const SCREEN_W = Dimensions.get('window').width
const SLIDE_W = SCREEN_W - 16  // calWrap paddingHorizontal: 8 per side
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

// 달을 하나의 숫자로: 넘긴 위치와 앞뒤 달 계산용
type Month = { year: number; month: number }
const toIndex = ({ year, month }: Month) => year * 12 + month - 1
const fromIndex = (i: number): Month => ({ year: Math.floor(i / 12), month: (i % 12) + 1 })
const thisMonth = (): Month => ({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 })
const BASE = toIndex(thisMonth()) // 이 달을 가로 위치 0으로 둔다
const slideX = (index: number) => {
  'worklet'
  return -(index - BASE) * SLIDE_W
}

// 오른쪽 위 프로필 버튼 3개. 고른 것만 이름과 함께 펼쳐진다
function CalendarSwitch({ tab, colors, names, user, partner, onChange }: {
  tab: CalendarTab
  colors: Record<CalendarTab, TabColors>
  names: { me: string; partner: string }
  user: User | null
  partner: User | null
  onChange: (tab: CalendarTab) => void
}) {
  const items: { key: CalendarTab; name: string }[] = [
    { key: 'me', name: names.me },
    { key: 'partner', name: names.partner },
    { key: 'us', name: '우리' },
  ]
  return (
    <View style={styles.switchRow}>
      {items.map(({ key, name }) => {
        const on = tab === key
        const person = key === 'me' ? user : partner
        const c = colors[key]
        return (
          <TouchableOpacity
            key={key}
            style={[styles.switchItem, on ? [styles.switchOn, { backgroundColor: c.soft }] : styles.switchOff]}
            onPress={() => onChange(key)}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${name} 캘린더`}
          >
            <View style={[styles.face, { borderColor: c.color }, key === 'us' && { backgroundColor: c.color }]}>
              {key === 'us' ? <Ionicons name="heart" size={17} color="#fff" />
                : person?.avatar_url ? <Image source={{ uri: person.avatar_url }} style={styles.faceImg} contentFit="cover" cachePolicy="memory-disk" />
                : <DefaultAvatar userId={person?.id} size={30} />}
            </View>
            {on && <Text style={[styles.switchName, { color: c.deep }]} numberOfLines={1}>{name}</Text>}
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

export default function CalendarScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const couple = useCoupleStore(s => s.couple)
  const themeKey = useThemeStore(s => s.themeKey)
  const user = useAuthStore(s => s.user)
  const partner = useCoupleStore(s => s.partner)
  const tab = useCalendarTabStore(s => s.tab)
  const setTab = useCalendarTabStore(s => s.setTab)
  const { bg, deep: sunday } = THEMES[themeKey]
  const colors = calendarColors(themeKey)
  const { color: primary, deep } = colors[tab]
  const names = coupleNames(couple, user, partner)

  // 화면으로 돌아올 때마다 다시 계산 (앱을 켜둔 채 날이 바뀐 경우)
  const [today, setToday] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  // 개인 캘린더(나 / 상대)에서 누른 날짜. 닫히는 동안에도 내용이 보이도록 날짜는 남겨둔다
  const [daySheet, setDaySheet] = useState({ visible: false, date: '' })
  const [composing, setComposing] = useState(false)
  const [currentMonth, setCurrentMonth] = useState(thisMonth)
  const monthIndex = toIndex(currentMonth)
  // 받아둔 달들의 일정 (달 번호 → 일정). 세 캘린더의 일정을 한 번에 받아두고 고른 캘린더 것만 보여준다
  const [months, setMonths] = useState<Record<number, CalendarEvent[]>>({})
  const monthEvents = months[monthIndex]
  const events = useMemo(() => (monthEvents ?? []).filter(e => inCalendarTab(e, tab, user?.id)), [monthEvents, tab, user?.id])
  const [monthPickerVisible, setMonthPickerVisible] = useState(false)
  const [pickerYear, setPickerYear] = useState(currentMonth.year)
  const [calHeight, setCalHeight] = useState(0)
  const [fetching, setFetching] = useState(false)
  // 날짜 그리드가 실제로 시작하는 y 위치 (헤더·리본·요일 줄 아래) — 로딩 스피너 위치 계산용
  const [gridTop, setGridTop] = useState(0)

  const goingToEvent = useRef(false)
  const numWeeks = weeksInMonth(currentMonth.year, currentMonth.month)

  // 입력창 자리를 남기고, 6주인 달도 스크롤 없이 다 보이는 높이 (화면이 작으면 아래로 스크롤)
  const dayH = useMemo(() => {
    if (calHeight === 0) return 60
    return Math.min(90, Math.max(64, Math.floor((calHeight - gridTop - QUICK_BAR_SPACE) / 6)))
  }, [calHeight, gridTop])

  const bottomSpace = tab === 'partner' ? 24 : QUICK_BAR_SPACE // 상대 캘린더에는 입력창이 없다

  const togetherDays = daysTogether(couple?.anniversary, parseDay(today))
  const nextDay = nextMilestone(couple?.anniversary, parseDay(today))

  const slideTarget = useRef(monthIndex) // 보고 있거나, 지금 넘어가고 있는 달
  const sliding = useRef(false)
  const afterSlide = useRef<(() => void)[]>([])
  const preparedMonth = useRef<number | null>(null)

  // 한 달치 일정을 받는다. 받아둔 달은 바로 보여주고 뒤에서 새로 고친다
  const requestSeq = useRef(0)
  const appliedSeq = useRef<Record<number, number>>({}) // 달마다 마지막으로 반영한 요청 번호
  const inFlight = useRef(new Set<number>())
  const loadMonth = useCallback(async (index: number) => {
    if (!couple) return
    const seq = ++requestSeq.current
    inFlight.current.add(index)
    try {
      const { year, month } = fromIndex(index)
      const data = await calendarApi.getByMonth(couple.id, year, month)
      const apply = () => {
        // 응답 순서가 뒤바뀌어도 더 나중에 보낸 요청의 결과를 덮어쓰지 않는다
        if ((appliedSeq.current[index] ?? 0) > seq) return
        appliedSeq.current[index] = seq
        setMonths(prev => ({ ...prev, [index]: data }))
      }
      // 넘어가는 중에 화면을 다시 그리면 버벅이므로 다 넘어간 뒤에 보여준다
      if (sliding.current) afterSlide.current.push(apply)
      else apply()
    } catch {} finally {
      inFlight.current.delete(index)
      if (slideTarget.current === index) setFetching(false)
    }
  }, [couple])
  const loadEvents = useCallback(() => loadMonth(monthIndex), [loadMonth, monthIndex])

  // 연동한 커플이 바뀌면 받아둔 달을 모두 버린다
  useEffect(() => { setMonths({}) }, [couple?.id])
  useEffect(() => {
    // 손으로 넘긴 달은 손을 떼는 순간 이미 불러오기 시작했다
    if (preparedMonth.current !== monthIndex) loadEvents()
    preparedMonth.current = null
    setFetching(inFlight.current.has(monthIndex))
  }, [loadEvents])

  const loadEventsRef = useRef(loadEvents)
  useEffect(() => { loadEventsRef.current = loadEvents }, [loadEvents])

  useFocusEffect(useCallback(() => {
    setToday(format(new Date(), 'yyyy-MM-dd'))
  }, []))

  const focusedOnce = useRef(false)
  useFocusEffect(useCallback(() => {
    if (goingToEvent.current) {
      goingToEvent.current = false
      loadEventsRef.current()
      return
    }
    // 달이 바뀌면 알아서 불러오므로, 이미 이번 달이면 직접 새로 고친다 (처음 열 때는 제외)
    if (focusedOnce.current && slideTarget.current === toIndex(thisMonth())) loadEventsRef.current()
    focusedOnce.current = true
    setCurrentMonth(p => (toIndex(p) === toIndex(thisMonth()) ? p : thisMonth()))
  }, []))

  // 날짜별 일정 화면에서 다른 달로 넘기면 뒤에 있는 캘린더도 그 달로 미리 바꿔둔다 (돌아올 때 깜빡이지 않게)
  const viewedDate = useViewedDateStore(s => s.viewedDate)
  useEffect(() => {
    if (!viewedDate) return
    const [year, month] = viewedDate.split('-').map(Number)
    setCurrentMonth(p => (p.year === year && p.month === month ? p : { year, month }))
  }, [viewedDate])

  // 우리 캘린더는 그날 일정을 상세 화면 모양으로 보여주는 화면으로, 개인 캘린더는 간단한 창으로
  const handleDayPress = useCallback((dateString: string) => {
    if (tab !== 'us') { setDaySheet({ visible: true, date: dateString }); return }
    if (goingToEvent.current) return // 빠르게 두 번 눌러도 화면이 한 번만 열리게
    goingToEvent.current = true
    router.push(`/day/${dateString}` as any)
  }, [router, tab])

  const closeDaySheet = () => setDaySheet(p => ({ ...p, visible: false }))

  // 새로 등록한 일정이 있는 달을 보여준다
  const handleSaved = (date: string) => {
    const [year, month] = date.split('-').map(Number)
    if (year === currentMonth.year && month === currentMonth.month) { loadEvents(); return }
    setMonths({}) // 다른 달로 옮긴 일정이 원래 달에 잠깐 남아 보이지 않게
    setCurrentMonth({ year, month })
  }

  // ── 좌우로 넘기기: 손가락을 따라 움직이는 일은 UI 스레드에서만 하고, 다 넘어간 뒤에 달을 바꾼다 ──
  const slide = useSharedValue(slideX(monthIndex))
  const target = useSharedValue(monthIndex)
  const dragStart = useSharedValue(0)
  const dragging = useSharedValue(false)
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value }] }))

  const flushAfterSlide = () => afterSlide.current.splice(0).forEach(apply => apply())
  const beginSlide = (index: number) => {
    sliding.current = true
    slideTarget.current = index
    preparedMonth.current = index
    loadMonthRef.current(index)
  }
  const endSlide = (index: number) => {
    if (!sliding.current) return
    sliding.current = false
    setCurrentMonth(fromIndex(index))
    flushAfterSlide()
  }
  const loadMonthRef = useRef(loadMonth)
  useEffect(() => { loadMonthRef.current = loadMonth }, [loadMonth])

  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-12, 12])
    .onStart(() => {
      // 넘어가는 중에 다시 잡으면 그 자리에서 이어서 움직인다
      dragging.value = true
      dragStart.value = slide.value
      runOnJS(endSlide)(target.value)
    })
    .onUpdate(e => { slide.value = dragStart.value + e.translationX })
    .onEnd(e => {
      dragging.value = false
      const flick = Math.abs(e.velocityX) > 400 && e.velocityX * e.translationX > 0
      const step = flick || Math.abs(e.translationX) > SLIDE_W * 0.25 ? (e.translationX > 0 ? -1 : 1) : 0
      const next = target.value + step
      target.value = next
      if (step !== 0) runOnJS(beginSlide)(next)
      slide.value = withTiming(slideX(next), { duration: 240, easing: Easing.out(Easing.cubic) }, finished => {
        if (finished && step !== 0) runOnJS(endSlide)(next)
      })
    })
    .onFinalize(() => {
      // 끌다가 다른 동작에 밀려 취소되면 제자리로 (그냥 누른 것은 해당 없음)
      if (!dragging.value) return
      dragging.value = false
      slide.value = withTiming(slideX(target.value), { duration: 200 })
    }), [])

  // 손으로 넘긴 게 아니라 달을 바로 바꿨으면(년/월 선택 등) 애니메이션 없이 그 위치로 옮긴다
  useLayoutEffect(() => {
    if (slideTarget.current === monthIndex) return
    slideTarget.current = monthIndex
    sliding.current = false
    target.value = monthIndex
    slide.value = slideX(monthIndex)
    flushAfterSlide()
  }, [monthIndex])

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: bg }]}>
      <ScrollView
        style={styles.flex1}
        contentContainerStyle={{ paddingBottom: bottomSpace }}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        directionalLockEnabled
        onLayout={(e: LayoutChangeEvent) => {
          const h = e.nativeEvent.layout.height
          if (h > 0) setCalHeight(h)
        }}
      >
      <GestureDetector gesture={pan}>
      {/* 5주인 달도 아래 빈 곳까지 넘길 수 있게 화면 높이를 채운다 */}
      <View style={[styles.calWrap, { minHeight: calHeight - bottomSpace }]} collapsable={false}>
        {/* 월 + 캘린더 전환 */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.monthBtn}
            onPress={() => { setPickerYear(currentMonth.year); setMonthPickerVisible(true) }}
            accessibilityLabel={`${currentMonth.year}년 ${currentMonth.month}월, 눌러서 바꾸기`}
          >
            <Text style={styles.monthText}>{currentMonth.month}월</Text>
            {currentMonth.year !== parseDay(today).getFullYear() && <Text style={styles.yearText}>{currentMonth.year}</Text>}
            <Ionicons name="chevron-down" size={16} color={COLORS.sub} />
          </TouchableOpacity>
          <CalendarSwitch tab={tab} colors={colors} names={names} user={user} partner={partner} onChange={setTab} />
        </View>

        {/* 함께한 날 + 다음 기념일 */}
        {togetherDays !== null && (
          <View style={styles.ddayRow}>
            <View style={styles.ddayLeft}>
              <Ionicons name="heart" size={16} color={colors.us.color} />
              <Text style={styles.ddayText}>함께한 지 <Text style={styles.ddayNum}>{togetherDays}일</Text></Text>
            </View>
            {nextDay && (
              <Text style={styles.ddayNext}>{nextDay.daysLeft === 0 ? `오늘은 ${nextDay.label}` : `${nextDay.label}까지 ${nextDay.daysLeft}일`}</Text>
            )}
          </View>
        )}

        {/* 요일 헤더 - 고정 (슬라이드 밖) */}
        <View style={styles.weekdayRow}>
          {WEEKDAYS.map((d, i) => (
            <Text key={d} style={[styles.weekdayText, i === 0 && { color: sunday }]}>{d}</Text>
          ))}
        </View>

        {/* 날짜 그리드만 슬라이드 - 이전/현재/다음 달을 나란히 */}
        <Animated.View
          onLayout={(e: LayoutChangeEvent) => setGridTop(e.nativeEvent.layout.y)}
          style={[{ height: numWeeks * dayH }, slideStyle]}
        >
          {calHeight > 0 && [monthIndex - 1, monthIndex, monthIndex + 1].map(index => (
            <View
              key={index}
              style={[styles.month, { left: -slideX(index) }]}
              accessibilityElementsHidden={index !== monthIndex}
              importantForAccessibility={index === monthIndex ? 'auto' : 'no-hide-descendants'}
            >
              {index !== monthIndex ? (
                <MonthNumbers {...fromIndex(index)} themeKey={themeKey} tab={tab} today={today} dayH={dayH} />
              ) : <MonthGrid
                {...fromIndex(index)}
                monthEvents={monthEvents}
                tab={tab}
                userId={user?.id}
                anniversary={couple?.anniversary}
                themeKey={themeKey}
                today={today}
                dayH={dayH}
                onPressDay={handleDayPress}
              />}
            </View>
          ))}
        </Animated.View>

        {/* 로딩 스피너 - 날짜 그리드 정중앙 (받아둔 달을 뒤에서 새로 고칠 때는 안 보임) */}
        {fetching && !monthEvents && (
          <View style={[styles.loadingSpinnerWrap, {
            top: gridTop + DAY_CELL_PAD_TOP,
            height: numWeeks * dayH - DAY_CELL_PAD_TOP,
          }]}>
            <ActivityIndicator color={primary} size="small" />
          </View>
        )}
      </View>
      </GestureDetector>
      </ScrollView>

      {/* 상대 캘린더는 보기 전용이라 입력창이 없다 */}
      {tab !== 'partner' && couple && (
        <QuickBar
          placeholder={tab === 'us' ? '함께할 일정을 적어보세요' : '새 일정을 적어보세요'}
          color={primary}
          onPress={() => setComposing(true)}
        />
      )}
      <EventComposeSheet
        visible={composing}
        owner={tab === 'me' ? 'me' : 'us'}
        onClose={() => setComposing(false)}
        onSaved={handleSaved}
      />

      <PersonalDaySheet
        visible={daySheet.visible}
        date={daySheet.date || today}
        events={events.filter(e => coversDay(e, daySheet.date))}
        colors={colors[tab]}
        readOnly={tab === 'partner'}
        onClose={closeDaySheet}
        onChanged={handleSaved}
        onOpenDetail={e => {
          closeDaySheet()
          goingToEvent.current = true
          router.push(`/event/${e.id}` as any)
        }}
      />

      {/* ── 년/월 선택 모달 ── */}
      <Modal visible={monthPickerVisible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setMonthPickerVisible(false)}>
        <Pressable style={styles.monthPickerOverlay} onPress={() => setMonthPickerVisible(false)}>
          <Pressable style={styles.monthPickerSheet} onPress={e => e.stopPropagation()}>
            <View style={styles.monthPickerYearRow}>
              <TouchableOpacity style={styles.navBtn} onPress={() => setPickerYear(y => y - 1)}>
                <Ionicons name="chevron-back" size={22} color={COLORS.sub} />
              </TouchableOpacity>
              <Text style={styles.monthPickerYear}>{pickerYear}년</Text>
              <TouchableOpacity style={styles.navBtn} onPress={() => setPickerYear(y => y + 1)}>
                <Ionicons name="chevron-forward" size={22} color={COLORS.sub} />
              </TouchableOpacity>
            </View>
            <View style={styles.monthGrid}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
                const isSelected = pickerYear === currentMonth.year && m === currentMonth.month
                return (
                  <TouchableOpacity
                    key={m}
                    style={[styles.monthChip, isSelected && { backgroundColor: deep }]}
                    onPress={() => {
                      setCurrentMonth({ year: pickerYear, month: m })
                      setMonthPickerVisible(false)
                    }}
                  >
                    <Text style={[styles.monthChipText, isSelected && { color: '#fff' }]}>{m}월</Text>
                  </TouchableOpacity>
                )
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex1: { flex: 1 },

  // ── 위쪽: 월 + 캘린더 전환 ──
  calWrap: { paddingHorizontal: 8, overflow: 'hidden' },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12, paddingRight: 8 },
  monthBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44 },
  monthText: { fontFamily: FONTS.extra, fontSize: 30, letterSpacing: -0.8, color: COLORS.ink },
  yearText: { fontFamily: FONTS.medium, fontSize: 16, color: COLORS.sub, marginTop: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  switchItem: { height: 42, borderRadius: 21, padding: 4, flexDirection: 'row', alignItems: 'center', gap: 7 },
  switchOn: { paddingRight: 14 },
  switchOff: { opacity: 0.5 },
  switchName: { fontFamily: FONTS.bold, fontSize: 16, maxWidth: 84 },
  face: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  faceImg: { width: 30, height: 30, borderRadius: 15 },
  ddayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingBottom: 10 },
  ddayLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ddayText: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.ink },
  ddayNum: { fontFamily: FONTS.extra },
  ddayNext: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub },

  // ── 달력 ──
  month: { position: 'absolute', top: 0, width: SLIDE_W },
  loadingSpinnerWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  weekdayRow: { height: 28, flexDirection: 'row', alignItems: 'center' },
  weekdayText: { flex: 1, textAlign: 'center', fontFamily: FONTS.semi, fontSize: 12, color: COLORS.sub },
  // ── 년/월 선택 모달 ──
  navBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  monthPickerOverlay: { flex: 1, backgroundColor: 'rgba(61,44,59,0.38)', justifyContent: 'center', alignItems: 'center' },
  monthPickerSheet: { backgroundColor: '#fff', borderRadius: 24, padding: 20, width: SCREEN_W - 48 },
  monthPickerYearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  monthPickerYear: { fontFamily: FONTS.bold, fontSize: 19, color: COLORS.ink },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthChip: { width: '22%', paddingVertical: 12, borderRadius: 12, backgroundColor: COLORS.field, alignItems: 'center' },
  monthChipText: { fontFamily: FONTS.semi, fontSize: 15, color: COLORS.body },
})
