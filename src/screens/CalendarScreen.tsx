import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import {
  View, Text, TouchableOpacity, Pressable, StyleSheet, ScrollView,
  Animated, Easing, LayoutChangeEvent,
  PanResponder, Dimensions, ActivityIndicator, Modal
} from 'react-native'
import Reanimated, { FadeIn } from 'react-native-reanimated'
import { Image } from 'expo-image'
import { useRouter, useFocusEffect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { format, differenceInCalendarDays } from 'date-fns'
import { Ionicons } from '@expo/vector-icons'
import DefaultAvatar from '../components/DefaultAvatar'
import EventComposeSheet from '../components/EventComposeSheet'
import QuickBar, { QUICK_BAR_SPACE } from '../components/QuickBar'
import { SkeletonBlock } from '../components/EventDetailSkeleton'
import { calendarApi } from '../lib/api'
import { coupleNames, inCalendarTab, parseDay } from '../lib/calendarTab'
import { daysLeftText, daysTogether, nextMilestone } from '../lib/anniversary'
import { useAuthStore, useCalendarTabStore, useCoupleStore, useThemeStore, useViewedDateStore } from '../store'
import type { CalendarEvent, User } from '../types'
import { calendarColors, COLORS, FONTS, THEMES, type CalendarTab, type TabColors } from '../theme'

const SCREEN_W = Dimensions.get('window').width
const SLIDE_W = SCREEN_W - 16  // calWrap paddingHorizontal: 8 per side
const DAY_CELL_PAD_TOP = 4  // 날짜 칸 안에서 숫자 위 여백 (로딩 스피너 위치 계산에도 사용)
const DAY_NUM_H = 32
const UPCOMING_COUNT = 2

const OTHER_MONTH = '#D9CDD2'
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

type DayItem = { dateString: string; day: number; otherMonth: boolean }

function buildDays(year: number, month: number) {
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const daysInMonth = new Date(year, month, 0).getDate()
  const prevMonthTotal = new Date(year, month - 1, 0).getDate()

  const days: DayItem[] = []

  for (let i = firstWeekday - 1; i >= 0; i--) {
    const d = prevMonthTotal - i
    const y = month === 1 ? year - 1 : year
    const m = month === 1 ? 12 : month - 1
    days.push({ dateString: `${y}-${pad(m)}-${pad(d)}`, day: d, otherMonth: true })
  }
  for (let d = 1; d <= daysInMonth; d++) {
    days.push({ dateString: `${year}-${pad(month)}-${pad(d)}`, day: d, otherMonth: false })
  }
  const numWeeks = Math.ceil(days.length / 7)
  const ny = month === 12 ? year + 1 : year
  const nm = month === 12 ? 1 : month + 1
  let nd = 1
  while (days.length < numWeeks * 7) {
    days.push({ dateString: `${ny}-${pad(nm)}-${pad(nd)}`, day: nd++, otherMonth: true })
  }

  return { days, numWeeks }
}

type UpcomingItem = { key: string; title: string; date: string; eventId?: string }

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

const pad = (n: number) => String(n).padStart(2, '0')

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
  const { color: primary, soft, deep } = colors[tab]
  const names = coupleNames(couple, user, partner)

  // 화면으로 돌아올 때마다 다시 계산 (앱을 켜둔 채 날이 바뀐 경우)
  const [today, setToday] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [upcomingEvents, setUpcomingEvents] = useState<CalendarEvent[]>([])
  const [compose, setCompose] = useState<{ pickDate: boolean } | null>(null)
  // 세 캘린더의 일정을 한 번에 받아두고 고른 캘린더 것만 보여준다 (바꿀 때 기다리지 않게)
  const [allEvents, setEvents] = useState<CalendarEvent[]>([])
  const [currentMonth, setCurrentMonth] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
  }))
  const [frozenPrevMonth, setFrozenPrevMonth] = useState(() => {
    const m = new Date().getMonth() + 1
    const y = new Date().getFullYear()
    return m === 1 ? { year: y - 1, month: 12 } : { year: y, month: m - 1 }
  })
  const [frozenNextMonth, setFrozenNextMonth] = useState(() => {
    const m = new Date().getMonth() + 1
    const y = new Date().getFullYear()
    return m === 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 }
  })
  const events = useMemo(() => allEvents.filter(e => inCalendarTab(e, tab, user?.id)), [allEvents, tab, user?.id])
  const [monthPickerVisible, setMonthPickerVisible] = useState(false)
  const [pickerYear, setPickerYear] = useState(currentMonth.year)
  const [calHeight, setCalHeight] = useState(0)
  const [loading, setLoading] = useState(false)
  // 날짜 그리드가 실제로 시작하는 y 위치 (헤더·리본·요일 줄 아래) — 로딩 스피너 위치 계산용
  const [gridTop, setGridTop] = useState(0)

  const slideAnim = useRef(new Animated.Value(0)).current
  const isAnimating = useRef(false)
  const goingToEvent = useRef(false)
  const pendingSlideReset = useRef<number>(0)

  const { days, numWeeks } = useMemo(() => buildDays(currentMonth.year, currentMonth.month), [currentMonth])

  const { days: prevDays, numWeeks: prevNumWeeks } = useMemo(
    () => buildDays(frozenPrevMonth.year, frozenPrevMonth.month),
    [frozenPrevMonth]
  )

  const { days: nextDays, numWeeks: nextNumWeeks } = useMemo(
    () => buildDays(frozenNextMonth.year, frozenNextMonth.month),
    [frozenNextMonth]
  )

  // 다가오는 일정과 입력창 자리를 남기고 5주를 채운다. 화면이 작거나 6주인 달은 아래로 스크롤
  const dayH = useMemo(() => {
    if (calHeight === 0) return 60
    const below = 46 + UPCOMING_COUNT * 53 + QUICK_BAR_SPACE
    return Math.min(78, Math.max(58, Math.floor((calHeight - gridTop - below) / 5)))
  }, [calHeight, gridTop])

  // currentMonth가 바뀐 후: 위치 리셋 + frozen 인접 달 동기화
  useEffect(() => {
    if (pendingSlideReset.current) {
      pendingSlideReset.current = 0
      slideAnim.setValue(0)
    }
    setFrozenPrevMonth(
      currentMonth.month === 1
        ? { year: currentMonth.year - 1, month: 12 }
        : { year: currentMonth.year, month: currentMonth.month - 1 }
    )
    setFrozenNextMonth(
      currentMonth.month === 12
        ? { year: currentMonth.year + 1, month: 1 }
        : { year: currentMonth.year, month: currentMonth.month + 1 }
    )
  }, [currentMonth])

  // 날짜별 일정 제목
  const titlesByDate = useMemo(() => {
    const map: Record<string, string[]> = {}
    events.forEach(e => { (map[e.event_date] ??= []).push(e.title) })
    return map
  }, [events])

  // 사귄 날 기준 100일 단위·N주년 자동 표시 (현재 달만)
  const milestonesByDate = useMemo(() => {
    const map: Record<string, string> = {}
    if (!couple?.anniversary || tab !== 'us') return map // 기념일은 우리 캘린더에만
    const [sy, sm, sd] = couple.anniversary.split('-').map(Number)
    const start = new Date(sy, sm - 1, sd)
    const daysInMonth = new Date(currentMonth.year, currentMonth.month, 0).getDate()
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(currentMonth.year, currentMonth.month - 1, d)
      const key = `${currentMonth.year}-${pad(currentMonth.month)}-${pad(d)}`
      const years = currentMonth.year - sy
      if (years > 0 && currentMonth.month === sm && d === sd) {
        map[key] = `${years}주년`
        continue
      }
      const n = differenceInCalendarDays(date, start) + 1
      if (n > 0 && n % 100 === 0) map[key] = `${n}일`
    }
    return map
  }, [couple?.anniversary, currentMonth, tab])

  const togetherDays = daysTogether(couple?.anniversary, parseDay(today))
  const nextDay = nextMilestone(couple?.anniversary, parseDay(today))

  const upcoming = useMemo<UpcomingItem[]>(() => {
    const items: UpcomingItem[] = upcomingEvents
      .filter(e => inCalendarTab(e, tab, user?.id))
      .map(e => ({ key: `${e.id}-${e.event_date}`, title: e.title, date: e.event_date, eventId: e.id }))
    if (tab === 'us' && nextDay) {
      items.push({ key: 'milestone', title: `우리 ${nextDay.label}`, date: nextDay.date })
    }
    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, UPCOMING_COUNT)
  }, [upcomingEvents, tab, user?.id, nextDay?.date, nextDay?.label])

  // 날짜별 첫 번째 이미지 URL
  const imagesByDate = useMemo(() => {
    const map: Record<string, { url: string; thumb: string | null }> = {}
    events.forEach(e => {
      if (map[e.event_date]) return // 이미 있으면 건너뜀
      const firstImg = e.media?.find(m => m.media_type === 'image')
      if (firstImg) map[e.event_date] = { url: firstImg.url, thumb: firstImg.thumbnail_url }
    })
    return map
  }, [events])

  // 사진이 하나씩 뜨지 않도록, 그 달 썸네일을 모두 받은 뒤 한꺼번에 보여준다
  // (느린 네트워크에서는 최대 3초까지만 기다림. 다시 불러올 때는 보이던 사진을 유지)
  const [shownImages, setShownImages] = useState<typeof imagesByDate>({})
  useEffect(() => {
    const images = Object.values(imagesByDate)
    if (images.length === 0) { setShownImages(imagesByDate); return }
    let cancelled = false
    const reveal = () => {
      if (cancelled) return
      cancelled = true
      setShownImages(imagesByDate)
      // 선명한 원본은 썸네일을 띄운 다음에 받는다 (먼저 받으면 썸네일이 늦어짐)
      Image.prefetch(images.map(i => i.url)).catch(() => {})
    }
    const timer = setTimeout(reveal, 3000)
    Image.prefetch(images.map(i => i.thumb ?? i.url)).then(reveal, reveal)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [imagesByDate])

  const loadEvents = useCallback(async () => {
    if (!couple) return
    setLoading(true)
    try {
      const data = await calendarApi.getByMonth(couple.id, currentMonth.year, currentMonth.month)
      setEvents(data)
    } catch {} finally {
      setLoading(false)
    }
  }, [couple, currentMonth])

  useEffect(() => { loadEvents() }, [loadEvents])

  const loadUpcoming = useCallback(async () => {
    if (!couple) return
    try { setUpcomingEvents(await calendarApi.getUpcoming(couple.id, format(new Date(), 'yyyy-MM-dd'))) } catch {}
  }, [couple?.id])

  const loadEventsRef = useRef(loadEvents)
  useEffect(() => { loadEventsRef.current = loadEvents }, [loadEvents])

  useFocusEffect(useCallback(() => {
    setToday(format(new Date(), 'yyyy-MM-dd'))
    loadUpcoming()
  }, [loadUpcoming]))

  useFocusEffect(useCallback(() => {
    if (goingToEvent.current) {
      goingToEvent.current = false
      loadEventsRef.current()
      return
    }
    const now = new Date()
    setCurrentMonth({ year: now.getFullYear(), month: now.getMonth() + 1 })
  }, []))

  // 날짜별 일정 화면에서 다른 달로 넘기면 뒤에 있는 캘린더도 그 달로 미리 바꿔둔다 (돌아올 때 깜빡이지 않게)
  const viewedDate = useViewedDateStore(s => s.viewedDate)
  useEffect(() => {
    if (!viewedDate) return
    const [year, month] = viewedDate.split('-').map(Number)
    setCurrentMonth(p => (p.year === year && p.month === month ? p : { year, month }))
  }, [viewedDate])

  // 날짜를 누르면 그날 일정을 상세 화면 모양으로 보여주는 화면으로 이동
  const handleDayPress = useCallback((dateString: string) => {
    if (goingToEvent.current) return // 빠르게 두 번 눌러도 화면이 한 번만 열리게
    goingToEvent.current = true
    router.push(`/day/${dateString}` as any)
  }, [router])

  const handleUpcomingPress = (item: UpcomingItem) => {
    if (goingToEvent.current) return
    goingToEvent.current = true
    router.push((item.eventId ? `/event/${item.eventId}` : `/day/${item.date}`) as any)
  }

  // 새로 등록한 일정이 있는 달을 보여준다
  const handleSaved = (date: string) => {
    const [year, month] = date.split('-').map(Number)
    if (year === currentMonth.year && month === currentMonth.month) loadEvents()
    else setCurrentMonth({ year, month })
    loadUpcoming()
  }

  const changeMonthWithAnim = useCallback((direction: 'prev' | 'next') => {
    if (isAnimating.current) return
    isAnimating.current = true
    const outX = direction === 'prev' ? SLIDE_W : -SLIDE_W
    Animated.timing(slideAnim, { toValue: outX, duration: 200, easing: Easing.out(Easing.ease), useNativeDriver: true }).start(() => {
      pendingSlideReset.current = 1
      setCurrentMonth(p =>
        direction === 'prev'
          ? (p.month === 1 ? { year: p.year - 1, month: 12 } : { ...p, month: p.month - 1 })
          : (p.month === 12 ? { year: p.year + 1, month: 1 } : { ...p, month: p.month + 1 })
      )
      isAnimating.current = false
    })
  }, [slideAnim])

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gs) =>
      Math.abs(gs.dx) > Math.abs(gs.dy) && Math.abs(gs.dx) > 10,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      slideAnim.stopAnimation()
    },
    onPanResponderMove: (_, gs) => {
      slideAnim.setValue(gs.dx)
    },
    onPanResponderRelease: (_, gs) => {
      const { dx, vx } = gs
      const flick = Math.abs(vx) > 0.4
      const dragged = Math.abs(dx) > SCREEN_W * 0.25

      if ((flick || dragged) && dx > 0) {
        const duration = Math.min(220, Math.max(120, (SLIDE_W - dx) / Math.max(Math.abs(vx), 0.5) * 0.4))
        Animated.timing(slideAnim, { toValue: SLIDE_W, duration, easing: Easing.out(Easing.ease), useNativeDriver: true }).start(() => {
          pendingSlideReset.current = 1
          setCurrentMonth(p => p.month === 1 ? { year: p.year - 1, month: 12 } : { ...p, month: p.month - 1 })
        })
      } else if ((flick || dragged) && dx < 0) {
        const duration = Math.min(220, Math.max(120, (SLIDE_W + dx) / Math.max(Math.abs(vx), 0.5) * 0.4))
        Animated.timing(slideAnim, { toValue: -SLIDE_W, duration, easing: Easing.out(Easing.ease), useNativeDriver: true }).start(() => {
          pendingSlideReset.current = 1
          setCurrentMonth(p => p.month === 12 ? { year: p.year + 1, month: 1 } : { ...p, month: p.month + 1 })
        })
      } else {
        Animated.timing(slideAnim, { toValue: 0, duration: 220, easing: Easing.out(Easing.ease), useNativeDriver: true }).start()
      }
    },
    onPanResponderTerminate: () => {
      Animated.timing(slideAnim, { toValue: 0, duration: 200, easing: Easing.out(Easing.ease), useNativeDriver: true }).start()
    },
  })).current

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: bg }]}>
      <ScrollView
        style={styles.flex1}
        contentContainerStyle={{ paddingBottom: tab === 'partner' ? 24 : QUICK_BAR_SPACE }}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        directionalLockEnabled
        onLayout={(e: LayoutChangeEvent) => {
          const h = e.nativeEvent.layout.height
          if (h > 0) setCalHeight(h)
        }}
      >
      <View style={styles.calWrap} {...panResponder.panHandlers}>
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
          style={[styles.slideWrap, { transform: [{ translateX: slideAnim }] }]}
          shouldRasterizeIOS
          renderToHardwareTextureAndroid
        >

          {calHeight > 0 && (
            <React.Fragment>
              {/* 이전 달 그리드 */}
              <View style={[styles.adjGridPrev, { height: prevNumWeeks * dayH }]} shouldRasterizeIOS renderToHardwareTextureAndroid>
                {Array.from({ length: prevNumWeeks }, (_, wi) => (
                  <View key={wi} style={[styles.weekRow, { height: dayH }]}>
                    {prevDays.slice(wi * 7, wi * 7 + 7).map((day, di) => {
                      const isToday = !day.otherMonth && day.dateString === today
                      return (
                        <View key={di} style={styles.dayCell}>
                          <View style={[styles.dayCircle, isToday && { backgroundColor: deep }]}>
                            <Text style={[styles.dayNum, { color: isToday ? '#fff' : day.otherMonth ? OTHER_MONTH : di === 0 ? sunday : COLORS.ink }]}>{day.day}</Text>
                          </View>
                        </View>
                      )
                    })}
                  </View>
                ))}
              </View>

              {/* 현재 달 그리드 */}
              <View style={styles.gridWrap}>
                {Array.from({ length: numWeeks }, (_, wi) => (
                  <View key={wi} style={[styles.weekRow, { height: dayH }]}>
                    {days.slice(wi * 7, wi * 7 + 7).map((day, di) => {
                      const isToday = !day.otherMonth && day.dateString === today
                      const img = !day.otherMonth ? shownImages[day.dateString] : undefined
                      const photoPending = !img && !day.otherMonth && !!imagesByDate[day.dateString]
                      const milestone = !day.otherMonth ? milestonesByDate[day.dateString] : undefined
                      const labels = day.otherMonth ? [] : [...(milestone ? [milestone] : []), ...(titlesByDate[day.dateString] ?? [])]
                      return (
                        <TouchableOpacity
                          key={di}
                          style={styles.dayCell}
                          onPress={() => !day.otherMonth && handleDayPress(day.dateString)}
                          disabled={day.otherMonth}
                          activeOpacity={0.75}
                          accessibilityLabel={day.otherMonth ? undefined : [`${currentMonth.month}월 ${day.day}일`, ...labels].join(', ')}
                        >
                          {/* 사진을 받는 동안: 사진 자리가 왼쪽 위부터 물결처럼 은은하게 숨 쉰다 */}
                          {photoPending && <SkeletonBlock style={styles.dayPhoto} delay={(wi + di) * 80} />}
                          {/* 사진이 있는 날: 칸을 가득 채우고 날짜를 위에 얹음 (작은 썸네일 먼저 → 선명한 사진) */}
                          {img ? (
                            <Reanimated.View entering={FadeIn.duration(350)} style={[styles.dayPhoto, isToday && { borderWidth: 2, borderColor: deep }]}>
                              <Image
                                source={{ uri: img.url }}
                                placeholder={img.thumb ? { uri: img.thumb } : undefined}
                                placeholderContentFit="cover"
                                style={StyleSheet.absoluteFill}
                                contentFit="cover"
                                cachePolicy="memory-disk"
                              />
                              <View style={styles.dayPhotoDim} />
                              <Text style={styles.dayNumOnPhoto}>{day.day}</Text>
                              {milestone && (
                                <View style={styles.milestonePill}>
                                  <Text style={[styles.milestoneText, { color: deep }]} numberOfLines={1}>{milestone}</Text>
                                </View>
                              )}
                            </Reanimated.View>
                          ) : (
                            <>
                              <View style={[styles.dayCircle, isToday && { backgroundColor: deep }]}>
                                <Text style={[styles.dayNum, { color: isToday ? '#fff' : day.otherMonth ? OTHER_MONTH : di === 0 ? sunday : COLORS.ink }]}>{day.day}</Text>
                              </View>
                              {labels.length > 0 && !photoPending && (
                                <View style={[styles.eventLabel, { backgroundColor: soft }]}>
                                  <Text style={[styles.eventLabelText, styles.eventLabelTitle, { color: deep }]} numberOfLines={1} ellipsizeMode="clip">{labels[0]}</Text>
                                  {labels.length > 1 && <Text style={[styles.eventLabelText, { color: deep }]}>+{labels.length - 1}</Text>}
                                </View>
                              )}
                            </>
                          )}
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                ))}
              </View>

              {/* 다음 달 그리드 */}
              <View style={[styles.adjGridNext, { height: nextNumWeeks * dayH }]} shouldRasterizeIOS renderToHardwareTextureAndroid>
                {Array.from({ length: nextNumWeeks }, (_, wi) => (
                  <View key={wi} style={[styles.weekRow, { height: dayH }]}>
                    {nextDays.slice(wi * 7, wi * 7 + 7).map((day, di) => {
                      const isToday = !day.otherMonth && day.dateString === today
                      return (
                        <View key={di} style={styles.dayCell}>
                          <View style={[styles.dayCircle, isToday && { backgroundColor: deep }]}>
                            <Text style={[styles.dayNum, { color: isToday ? '#fff' : day.otherMonth ? OTHER_MONTH : di === 0 ? sunday : COLORS.ink }]}>{day.day}</Text>
                          </View>
                        </View>
                      )
                    })}
                  </View>
                ))}
              </View>
            </React.Fragment>
          )}

        </Animated.View>

        {/* 로딩 스피너 - 날짜 그리드 정중앙 */}
        {loading && (
          <View style={[styles.loadingSpinnerWrap, {
            top: gridTop + DAY_CELL_PAD_TOP,
            height: numWeeks * dayH - DAY_CELL_PAD_TOP,
          }]}>
            <ActivityIndicator color={primary} size="small" />
          </View>
        )}
      </View>

        {/* 다가오는 일정 */}
        <View style={styles.upcoming}>
          <Text style={styles.upcomingHead}>다가오는 일정</Text>
          {upcoming.length === 0 && <Text style={styles.upcomingEmpty}>아직 잡힌 일정이 없어요</Text>}
          {upcoming.map((item, i) => {
            const day = parseDay(item.date)
            const sameMonth = item.date.slice(0, 7) === today.slice(0, 7)
            return (
              <TouchableOpacity key={item.key} style={[styles.upcomingRow, i > 0 && styles.upcomingLine]} onPress={() => handleUpcomingPress(item)} activeOpacity={0.7}>
                <View style={styles.upcomingDate}>
                  <Text style={[styles.upcomingDay, { color: deep }]}>{day.getDate()}</Text>
                  <Text style={styles.upcomingSub}>{sameMonth ? WEEKDAYS[day.getDay()] : `${day.getMonth() + 1}월`}</Text>
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.upcomingTitle} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.upcomingSub}>{daysLeftText(differenceInCalendarDays(day, parseDay(today)))}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.faint} />
              </TouchableOpacity>
            )
          })}
        </View>
      </ScrollView>

      {/* 상대 캘린더는 보기 전용이라 입력창이 없다 */}
      {tab !== 'partner' && couple && (
        <QuickBar
          placeholder={tab === 'us' ? '함께할 일정을 적어보세요' : '새 일정을 적어보세요'}
          color={primary}
          chip={{ label: '오늘', soft, deep }}
          onPress={() => setCompose({ pickDate: false })}
          onPressChip={() => setCompose({ pickDate: true })}
        />
      )}
      <EventComposeSheet
        visible={!!compose}
        owner={tab === 'me' ? 'me' : 'us'}
        pickDateFirst={compose?.pickDate}
        onClose={() => setCompose(null)}
        onSaved={handleSaved}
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
  slideWrap: {},
  gridWrap: {},
  adjGridPrev: { position: 'absolute', top: 0, right: '100%', width: '100%' },
  adjGridNext: { position: 'absolute', top: 0, left: '100%', width: '100%' },
  loadingSpinnerWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  weekdayRow: { height: 28, flexDirection: 'row', alignItems: 'center' },
  weekdayText: { flex: 1, textAlign: 'center', fontFamily: FONTS.semi, fontSize: 12, color: COLORS.sub },
  weekRow: { flexDirection: 'row' },
  dayCell: { flex: 1, alignItems: 'center', paddingTop: DAY_CELL_PAD_TOP, paddingHorizontal: 1, overflow: 'hidden' },
  dayCircle: { width: DAY_NUM_H, height: DAY_NUM_H, borderRadius: DAY_NUM_H / 2, alignItems: 'center', justifyContent: 'center' },
  dayNum: { fontFamily: FONTS.semi, fontSize: 16 },
  eventLabel: { flexDirection: 'row', gap: 2, maxWidth: '100%', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2, marginTop: 1 },
  eventLabelTitle: { flexShrink: 1 },
  eventLabelText: { fontFamily: FONTS.semi, fontSize: 11 },
  dayPhoto: {
    position: 'absolute', top: 2, bottom: 2, left: 2, right: 2,
    borderRadius: 12, overflow: 'hidden', backgroundColor: '#F3ECEF',
  },
  // 밝은 사진 위에서도 날짜가 읽히도록 살짝 어둡게
  dayPhotoDim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.18)' },
  dayNumOnPhoto: {
    position: 'absolute', top: 5, left: 7, fontFamily: FONTS.bold, fontSize: 15, color: '#fff',
    textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
  milestonePill: { position: 'absolute', left: 4, bottom: 4, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, backgroundColor: '#fff' },
  milestoneText: { fontFamily: FONTS.bold, fontSize: 11 },

  // ── 다가오는 일정 ──
  upcoming: { paddingHorizontal: 20, paddingTop: 14 },
  upcomingHead: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.ink, marginBottom: 2 },
  upcomingEmpty: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub, paddingVertical: 14 },
  upcomingRow: { height: 53, flexDirection: 'row', alignItems: 'center', gap: 14 },
  upcomingLine: { borderTopWidth: 1, borderTopColor: COLORS.line },
  upcomingDate: { width: 34, alignItems: 'center' },
  upcomingDay: { fontFamily: FONTS.bold, fontSize: 19 },
  upcomingTitle: { fontFamily: FONTS.semi, fontSize: 16, color: COLORS.ink },
  upcomingSub: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.sub, marginTop: 1 },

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
