import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import {
  View, Text, TouchableOpacity, Pressable, StyleSheet,
  Animated, Easing, LayoutChangeEvent,
  PanResponder, Dimensions, ActivityIndicator, Modal
} from 'react-native'
import Reanimated, { FadeIn } from 'react-native-reanimated'
import { Image } from 'expo-image'
import { useRouter, useFocusEffect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { format, differenceInCalendarDays } from 'date-fns'
import { SkeletonBlock } from '../components/EventDetailSkeleton'
import { calendarApi } from '../lib/api'
import { useCoupleStore, useThemeStore, useViewedDateStore } from '../store'
import type { CalendarEvent, EventCategory } from '../types'
import { FONT_HEADING, THEMES } from '../theme'

const PINK = '#FF6B9D'  // StyleSheet 기본값용
const SCREEN_W = Dimensions.get('window').width
const SLIDE_W = SCREEN_W - 16  // calWrap paddingHorizontal: 8 per side
const CAL_HEADER_H = 56
const CAL_WEEKDAY_H = 34
const DAY_CELL_PAD_TOP = 6  // 날짜 칸 안에서 숫자 위 여백 (로딩 스피너 위치 계산에도 사용)
const CAL_RIBBON_H = 36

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

const pad = (n: number) => String(n).padStart(2, '0')

export default function CalendarScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const couple = useCoupleStore(s => s.couple)
  const themeKey = useThemeStore(s => s.themeKey)
  const { color: primary, soft, deep, bg } = THEMES[themeKey]

  const today = useMemo(() => format(new Date(), 'yyyy-MM-dd'), [])
  const [events, setEvents] = useState<CalendarEvent[]>([])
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

  const ribbonH = couple?.anniversary ? CAL_RIBBON_H : 0

  const dayH = useMemo(() => {
    if (calHeight === 0) return 60
    // 6주가 남는 공간에 딱 맞도록: 잰 그리드 시작 위치가 있으면 그걸 쓰고, 없으면 상수로 추정 (+4 = 요일 줄 marginBottom)
    const top = gridTop > 0 ? gridTop : CAL_HEADER_H + ribbonH + CAL_WEEKDAY_H + 4
    return Math.floor((calHeight - top) / 6)
  }, [calHeight, ribbonH, gridTop])

  const circleSize = Math.min(44, dayH - 14)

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

  // 날짜별 일정 카테고리 목록 (점 색상용)
  const categoriesByDate = useMemo(() => {
    const map: Record<string, EventCategory[]> = {}
    events.forEach(e => { (map[e.event_date] ??= []).push(e.category) })
    return map
  }, [events])

  // 사귄 날 기준 100일 단위·N주년 자동 표시 (현재 달만)
  const milestonesByDate = useMemo(() => {
    const map: Record<string, string> = {}
    if (!couple?.anniversary) return map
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
  }, [couple?.anniversary, currentMonth])

  const daysTogether = couple?.anniversary
    ? Math.floor((new Date().getTime() - new Date(couple.anniversary).getTime()) / (1000 * 60 * 60 * 24)) + 1
    : null

  const iconsByDate = useMemo(() => {
    const map: Record<string, string> = {}
    events.forEach(e => {
      if (e.category === 'anniversary' && e.icon) map[e.event_date] = e.icon
    })
    return map
  }, [events])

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

  const loadEventsRef = useRef(loadEvents)
  useEffect(() => { loadEventsRef.current = loadEvents }, [loadEvents])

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

  const prevMonth = useCallback(() => changeMonthWithAnim('prev'), [changeMonthWithAnim])
  const nextMonth = useCallback(() => changeMonthWithAnim('next'), [changeMonthWithAnim])

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gs) =>
      Math.abs(gs.dx) > Math.abs(gs.dy) && Math.abs(gs.dx) > 10,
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
      {/* ── 커스텀 캘린더 ── */}
      <View
        style={styles.calWrap}
        onLayout={(e: LayoutChangeEvent) => {
          const h = e.nativeEvent.layout.height
          if (h > 0) setCalHeight(h)
        }}
        {...panResponder.panHandlers}
      >
        {/* 월 헤더 - 애니메이션 밖에 고정 */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.navBtn} onPress={prevMonth}>
            <Text style={[styles.navArrow, { color: primary }]}>‹</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setPickerYear(currentMonth.year); setMonthPickerVisible(true) }}>
            <Text style={[styles.monthText, { fontFamily: FONT_HEADING }]}>{currentMonth.year}년 {currentMonth.month}월 ▾</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.navBtn} onPress={nextMonth}>
            <Text style={[styles.navArrow, { color: primary }]}>›</Text>
          </TouchableOpacity>
        </View>

        {/* 함께한 지 며칠째 리본 */}
        {daysTogether !== null && (
          <View style={[styles.ddayRibbon, { backgroundColor: soft, borderColor: primary + '30' }]}>
            <Text style={[styles.ddayRibbonText, { color: deep }]}>💌 함께한 지 {daysTogether}일째</Text>
          </View>
        )}

        {/* 요일 헤더 - 고정 (슬라이드 밖) */}
        <View style={styles.weekdayRow}>
          {WEEKDAYS.map((d, i) => (
            <Text key={d} style={[styles.weekdayText, i === 0 && { color: deep }, i === 6 && { color: primary }]}>
              {d}
            </Text>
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
                      const nc = isToday ? primary : di === 0 && !day.otherMonth ? deep : di === 6 && !day.otherMonth ? primary : day.otherMonth ? '#ddd' : '#111'
                      return (
                        <View key={di} style={styles.dayCell}>
                          <View style={[styles.dayCircle, { width: circleSize, height: circleSize, borderRadius: circleSize / 2 }, isToday && { borderWidth: 1.5, borderColor: primary }]}>
                            <Text style={[styles.dayNum, { color: nc }]}>{day.day}</Text>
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
                      const dayCats = !day.otherMonth ? (categoriesByDate[day.dateString] ?? []) : []
                      const hasEvent = dayCats.length > 0
                      const img = !day.otherMonth ? shownImages[day.dateString] : undefined
                      const photoPending = !img && !day.otherMonth && !!imagesByDate[day.dateString]
                      const hasImg = !!img
                      const dayIcon = !day.otherMonth ? iconsByDate[day.dateString] : undefined
                      const milestone = !day.otherMonth ? milestonesByDate[day.dateString] : undefined
                      const numColor = isToday && !hasImg ? primary
                        : milestone ? deep
                        : hasImg ? '#fff'
                        : di === 0 && !day.otherMonth ? deep : di === 6 && !day.otherMonth ? primary
                        : day.otherMonth ? '#ddd' : '#3D2C3B'
                      return (
                        <TouchableOpacity
                          key={di}
                          style={styles.dayCell}
                          onPress={() => !day.otherMonth && handleDayPress(day.dateString)}
                          disabled={day.otherMonth}
                          activeOpacity={0.75}
                        >
                          {/* 사진을 받는 동안: 사진 자리가 왼쪽 위부터 물결처럼 은은하게 숨 쉰다 */}
                          {photoPending && <SkeletonBlock style={styles.dayPhoto} delay={(wi + di) * 80} />}
                          {/* 사진이 있는 날: 칸을 가득 채우고 날짜를 위에 얹음 (작은 썸네일 먼저 → 선명한 사진) */}
                          {img && (
                            <Reanimated.View entering={FadeIn.duration(350)} style={[styles.dayPhoto, isToday && { borderWidth: 2, borderColor: primary }]}>
                              <Image
                                source={{ uri: img.url }}
                                placeholder={img.thumb ? { uri: img.thumb } : undefined}
                                placeholderContentFit="cover"
                                style={StyleSheet.absoluteFill}
                                contentFit="cover"
                                cachePolicy="memory-disk"
                              />
                              <View style={styles.dayPhotoDim} />
                            </Reanimated.View>
                          )}
                          <View style={[styles.circleWrap, milestone && { marginBottom: 4 }]}>
                            <View style={[styles.dayCircle, { width: circleSize, height: circleSize, borderRadius: circleSize / 2 },
                              milestone && { backgroundColor: soft },
                              isToday && !hasImg && { borderWidth: 1.5, borderColor: primary },
                            ]}>
                              <Text style={[styles.dayNum, { color: numColor }, hasImg && !milestone && styles.dayNumOnPhoto]}>{day.day}</Text>
                            </View>
                          {milestone && (
                            <View style={[styles.milestonePill, { backgroundColor: deep, borderColor: bg }]}>
                              <Text style={styles.milestoneText} numberOfLines={1}>{milestone}</Text>
                            </View>
                          )}
                          </View>
                          {dayIcon && !hasImg && !photoPending && <Text style={styles.dayIcon}>{dayIcon}</Text>}
                          {hasEvent && !hasImg && !photoPending && !dayIcon && (
                            <View style={styles.dotCluster}>
                              {dayCats.slice(0, 3).map((cat, ci) => (
                                <View key={ci} style={[styles.clusterDot, { backgroundColor: cat === 'anniversary' ? deep : primary }]} />
                              ))}
                            </View>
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
                      const nc = isToday ? primary : di === 0 && !day.otherMonth ? deep : di === 6 && !day.otherMonth ? primary : day.otherMonth ? '#ddd' : '#111'
                      return (
                        <View key={di} style={styles.dayCell}>
                          <View style={[styles.dayCircle, { width: circleSize, height: circleSize, borderRadius: circleSize / 2 }, isToday && { borderWidth: 1.5, borderColor: primary }]}>
                            <Text style={[styles.dayNum, { color: nc }]}>{day.day}</Text>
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

        {/* 로딩 스피너 - 달마다 주 수(4/5/6주)가 달라도 항상 같은 자리(달력 날짜 영역 정중앙)에 표시
            숫자가 칸 위쪽에 붙어 있어서(dayCell paddingTop) 6줄 기준 첫 줄 숫자 위 ~ 마지막 줄 숫자 아래 범위의 가운데로 잡는다 */}
        {loading && (
          <View style={[styles.loadingSpinnerWrap, {
            top: gridTop + DAY_CELL_PAD_TOP,
            height: 5 * dayH + circleSize,
          }]}>
            <ActivityIndicator color={primary} size="small" />
          </View>
        )}
      </View>


      {/* ── 년/월 선택 모달 ── */}
      <Modal visible={monthPickerVisible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setMonthPickerVisible(false)}>
        <Pressable style={styles.monthPickerOverlay} onPress={() => setMonthPickerVisible(false)}>
          <Pressable style={styles.monthPickerSheet} onPress={e => e.stopPropagation()}>
            <View style={styles.monthPickerYearRow}>
              <TouchableOpacity style={styles.navBtn} onPress={() => setPickerYear(y => y - 1)}>
                <Text style={[styles.navArrow, { color: primary }]}>‹</Text>
              </TouchableOpacity>
              <Text style={styles.monthPickerYear}>{pickerYear}년</Text>
              <TouchableOpacity style={styles.navBtn} onPress={() => setPickerYear(y => y + 1)}>
                <Text style={[styles.navArrow, { color: primary }]}>›</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.monthGrid}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
                const isSelected = pickerYear === currentMonth.year && m === currentMonth.month
                return (
                  <TouchableOpacity
                    key={m}
                    style={[styles.monthChip, isSelected && { backgroundColor: primary }]}
                    onPress={() => {
                      setCurrentMonth({ year: pickerYear, month: m })
                      setMonthPickerVisible(false)
                    }}
                  >
                    <Text style={[styles.monthChipText, isSelected && { color: '#fff', fontWeight: '700' }]}>{m}월</Text>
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
  container: { flex: 1, backgroundColor: '#fff' },

  // ── Calendar ──
  calWrap: { flex: 1, paddingHorizontal: 8, overflow: 'hidden' },
  slideWrap: {},
  gridWrap: {},
  adjGridPrev: { position: 'absolute', top: 0, right: '100%', width: '100%' },
  adjGridNext: { position: 'absolute', top: 0, left: '100%', width: '100%' },
  loadingSpinnerWrap: {
    position: 'absolute', left: 0, right: 0,
    alignItems: 'center', justifyContent: 'center',
  },
  header: {
    height: CAL_HEADER_H,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  navBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  navArrow: { fontFamily: FONT_HEADING, fontSize: 28, color: PINK },
  monthText: { fontFamily: FONT_HEADING, fontSize: 17, fontWeight: '700', color: '#111' },
  ddayRibbon: {
    height: CAL_RIBBON_H - 6, marginHorizontal: 8, marginBottom: 6, paddingHorizontal: 12,
    borderRadius: 12, borderWidth: 1, justifyContent: 'center', alignItems: 'center',
  },
  ddayRibbonText: { fontFamily: FONT_HEADING, fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  weekdayRow: {
    height: CAL_WEEKDAY_H,
    flexDirection: 'row', alignItems: 'center',
    borderBottomWidth: 1, borderColor: '#f3f3f3',
    marginBottom: 4,
  },
  weekdayText: { fontFamily: FONT_HEADING, flex: 1, textAlign: 'center', fontSize: 12, color: '#bbb' },
  weekRow: { flexDirection: 'row' },
  dayCell: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', paddingTop: DAY_CELL_PAD_TOP, overflow: 'hidden' },
  dayCircle: { alignItems: 'center', justifyContent: 'center' },
  circleSelected: { backgroundColor: PINK },
  circleToday: { borderWidth: 1.5, borderColor: PINK },
  dayNum: { fontFamily: FONT_HEADING, fontSize: 14, color: '#111' },
  circleWrap: { alignItems: 'center' },
  milestonePill: {
    position: 'absolute', bottom: -6,
    paddingHorizontal: 4, height: 13, borderRadius: 7, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  milestoneText: { fontFamily: FONT_HEADING, fontSize: 8, lineHeight: 10, color: '#fff' },
  dotCluster: { flexDirection: 'row', gap: 2.5, marginTop: 3 },
  clusterDot: { width: 4, height: 4, borderRadius: 2 },
  dayIcon: { fontSize: 17, marginTop: 1, lineHeight: 19 },
  dayPhoto: {
    position: 'absolute', top: 2, bottom: 2, left: 2, right: 2,
    borderRadius: 10, overflow: 'hidden', backgroundColor: '#F3ECEF',
  },
  // 밝은 사진 위에서도 날짜가 읽히도록 살짝 어둡게
  dayPhotoDim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.2)' },
  dayNumOnPhoto: { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },

  // ── FAB ──
  fab: {
    position: 'absolute', bottom: 24, right: 24,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: PINK, alignItems: 'center', justifyContent: 'center',
    shadowColor: PINK, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  fabText: { fontFamily: FONT_HEADING, color: '#fff', fontSize: 30, lineHeight: 34 },

  // ── 년/월 선택 모달 ──
  monthPickerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  monthPickerSheet: { backgroundColor: '#fff', borderRadius: 20, padding: 20, width: SCREEN_W - 48 },
  monthPickerYearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  monthPickerYear: { fontFamily: FONT_HEADING, fontSize: 20, color: '#111' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthChip: { width: '22%', paddingVertical: 12, borderRadius: 12, backgroundColor: '#f5f5f5', alignItems: 'center' },
  monthChipText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#333' },
})
