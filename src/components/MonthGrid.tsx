import React, { memo, useEffect, useMemo, useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native'
import Reanimated, { FadeIn } from 'react-native-reanimated'
import { Image } from 'expo-image'
import { differenceInCalendarDays } from 'date-fns'
import { SkeletonBlock } from './EventDetailSkeleton'
import { inCalendarTab, parseDay } from '../lib/calendarTab'
import { coversDay, lastDay, layoutWeek, type CalendarItem } from '../lib/eventDates'
import { calendarColors, COLORS, FONTS, THEMES, type CalendarTab, type ThemeKey } from '../theme'
import type { CalendarEvent } from '../types'

export const DAY_CELL_PAD_TOP = 4 // 날짜 칸 안에서 숫자 위 여백 (로딩 스피너 위치 계산에도 사용)
const DAY_NUM_H = 26
const LANES = 2 // 하루에 보여줄 일정 수. 더 있으면 날짜 옆에 +개수
const BARS_TOP = DAY_CELL_PAD_TOP + DAY_NUM_H + 2 // 일정 막대가 시작하는 높이
const OTHER_MONTH = '#D9CDD2'

type DayItem = { dateString: string; day: number; otherMonth: boolean }
type DayImages = Record<string, { url: string; thumb: string | null }>

const pad = (n: number) => String(n).padStart(2, '0')

export const weeksInMonth = (year: number, month: number) =>
  Math.ceil((new Date(year, month - 1, 1).getDay() + new Date(year, month, 0).getDate()) / 7)

function buildDays(year: number, month: number): DayItem[] {
  const first = new Date(year, month - 1, 1).getDay()
  return Array.from({ length: weeksInMonth(year, month) * 7 }, (_, i) => {
    const d = new Date(year, month - 1, i - first + 1)
    return {
      dateString: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      day: d.getDate(),
      otherMonth: d.getMonth() !== month - 1,
    }
  })
}

// 사귄 날 기준 100일 단위·N주년 (그 달에 있는 것만)
function buildMilestones(anniversary: string | null | undefined, days: DayItem[]) {
  const map: Record<string, string> = {}
  if (!anniversary) return map
  const start = parseDay(anniversary)
  for (const { dateString, otherMonth } of days) {
    if (otherMonth) continue
    const date = parseDay(dateString)
    const years = date.getFullYear() - start.getFullYear()
    if (years > 0 && date.getMonth() === start.getMonth() && date.getDate() === start.getDate()) {
      map[dateString] = `${years}주년`
      continue
    }
    const n = differenceInCalendarDays(date, start) + 1
    if (n > 0 && n % 100 === 0) map[dateString] = `${n}일`
  }
  return map
}

// 넘길 때 옆에서 따라 나오는 달. 가볍게 움직이도록 날짜 숫자만 그린다
export const MonthNumbers = memo(function MonthNumbers({ year, month, themeKey, tab, today, dayH }: {
  year: number
  month: number
  themeKey: ThemeKey
  tab: CalendarTab
  today: string
  dayH: number
}) {
  const { deep } = calendarColors(themeKey)[tab]
  const days = useMemo(() => buildDays(year, month), [year, month])
  return (
    <>
      {Array.from({ length: days.length / 7 }, (_, wi) => (
        <View key={wi} style={[styles.weekRow, { height: dayH }]}>
          {days.slice(wi * 7, wi * 7 + 7).map((day, di) => (
            <View key={di} style={styles.dayCell}>
              <DayNumber day={day} sunday={di === 0 ? THEMES[themeKey].deep : null} today={today} deep={deep} />
            </View>
          ))}
        </View>
      ))}
    </>
  )
})

function DayNumber({ day, sunday, today, deep }: { day: DayItem; sunday: string | null; today: string; deep: string }) {
  const isToday = !day.otherMonth && day.dateString === today
  return (
    <View style={[styles.dayCircle, isToday && { backgroundColor: deep }]}>
      <Text style={[styles.dayNum, { color: isToday ? '#fff' : day.otherMonth ? OTHER_MONTH : sunday ?? COLORS.ink }]}>{day.day}</Text>
    </View>
  )
}

// 이미 받아둔 썸네일. 다시 보는 달은 기다림 없이 바로 보여준다
const readyThumbs = new Set<string>()

// 보고 있는 달의 날짜 칸
function MonthGrid({ year, month, monthEvents, tab, userId, anniversary, themeKey, today, dayH, onPressDay }: {
  year: number
  month: number
  monthEvents: CalendarEvent[] | undefined
  tab: CalendarTab
  userId?: string
  anniversary?: string | null
  themeKey: ThemeKey
  today: string
  dayH: number
  onPressDay: (date: string) => void
}) {
  const { soft, deep } = calendarColors(themeKey)[tab]
  const sunday = THEMES[themeKey].deep
  const days = useMemo(() => buildDays(year, month), [year, month])
  // 기념일은 우리 캘린더에만
  const milestones = useMemo(() => buildMilestones(tab === 'us' ? anniversary : null, days), [tab, anniversary, days])

  // 막대로 보여줄 일정(기념일 먼저)과 날짜별 첫 번째 사진. 여러 날 일정의 사진은 시작일에 보여준다
  const { items, images } = useMemo(() => {
    const items: CalendarItem[] = Object.entries(milestones).map(([date, title]) => ({ key: date, title, start: date, end: date }))
    const images: DayImages = {}
    for (const e of monthEvents ?? []) {
      if (!inCalendarTab(e, tab, userId)) continue
      items.push({ key: e.id, title: e.title, start: e.event_date, end: lastDay(e) })
      const img = images[e.event_date] ? undefined : e.media?.find(m => m.media_type === 'image')
      if (img) images[e.event_date] = { url: img.url, thumb: img.thumbnail_url }
    }
    // 먼저 시작한 일정, 같은 날이면 기념일 → 긴 일정 순으로 위에 놓는다
    const rank = (i: CalendarItem) => (i.key === i.start ? 0 : i.end > i.start ? 1 : 2)
    items.sort((a, b) => a.start.localeCompare(b.start) || rank(a) - rank(b) || b.end.localeCompare(a.end))
    return { items, images }
  }, [monthEvents, tab, userId, milestones])

  const weeks = useMemo(() => Array.from({ length: days.length / 7 }, (_, wi) => {
    const week = days.slice(wi * 7, wi * 7 + 7)
    // 우리 캘린더에서 사진이 있는 날은 사진만 보여준다 (막대는 그날을 건너뛴다)
    const open = week.map(d => (d.otherMonth || (tab === 'us' && images[d.dateString]) ? null : d.dateString))
    return { week, ...layoutWeek(items, open, LANES) }
  }), [items, images, days, tab])
  const barH = Math.min(18, Math.floor((dayH - BARS_TOP - 2) / LANES) - 1)

  // 사진이 하나씩 뜨지 않도록, 그 달 썸네일을 모두 받은 뒤 한꺼번에 보여준다
  // (느린 네트워크에서는 최대 3초까지만 기다림. 다시 불러올 때는 보이던 사진을 유지)
  const [loadedImages, setLoadedImages] = useState<DayImages>({})
  const wasReady = useMemo(() => Object.values(images).every(i => readyThumbs.has(i.thumb ?? i.url)), [images])
  const shownImages = wasReady ? images : loadedImages
  useEffect(() => {
    const list = Object.values(images)
    if (list.length === 0) { setLoadedImages(images); return }
    let done = false
    const reveal = () => {
      if (done) return
      done = true
      setLoadedImages(images)
      list.forEach(i => readyThumbs.add(i.thumb ?? i.url))
      // 선명한 원본은 썸네일을 띄운 다음에 받는다 (먼저 받으면 썸네일이 늦어짐)
      Image.prefetch(list.map(i => i.url)).catch(() => {})
    }
    const timer = setTimeout(reveal, 3000)
    Image.prefetch(list.map(i => i.thumb ?? i.url)).then(reveal, reveal)
    return () => { done = true; clearTimeout(timer) }
  }, [images])

  return (
    <>
      {weeks.map(({ week, bars, hidden }, wi) => (
        <View key={wi} style={[styles.weekRow, { height: dayH }]}>
          {week.map((day, di) => {
            const isToday = !day.otherMonth && day.dateString === today
            const img = !day.otherMonth && images[day.dateString] ? shownImages[day.dateString] : undefined
            const photoPending = !img && !day.otherMonth && !!images[day.dateString]
            const labels = day.otherMonth ? [] : items.filter(i => coversDay({ event_date: i.start, end_date: i.end }, day.dateString)).map(i => i.title)
            return (
              <TouchableOpacity
                key={di}
                style={styles.dayCell}
                onPress={() => onPressDay(day.dateString)}
                disabled={day.otherMonth}
                activeOpacity={0.75}
                accessibilityLabel={day.otherMonth ? undefined : [`${month}월 ${day.day}일`, ...labels].join(', ')}
              >
                {/* 사진을 받는 동안: 사진 자리가 왼쪽 위부터 물결처럼 은은하게 숨 쉰다 */}
                {photoPending && <SkeletonBlock style={styles.dayPhoto} delay={(wi + di) * 80} />}
                {/* 사진이 있는 날: 칸을 가득 채우고 날짜를 위에 얹음 (작은 썸네일 먼저 → 선명한 사진) */}
                {img ? (
                  <Reanimated.View entering={wasReady ? undefined : FadeIn.duration(350)} style={[styles.dayPhoto, isToday && { borderWidth: 2, borderColor: deep }]}>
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
                    {milestones[day.dateString] && (
                      <View style={styles.milestonePill}>
                        <Text style={[styles.milestoneText, { color: deep }]} numberOfLines={1}>{milestones[day.dateString]}</Text>
                      </View>
                    )}
                  </Reanimated.View>
                ) : (
                  <DayNumber day={day} sunday={di === 0 ? sunday : null} today={today} deep={deep} />
                )}
                {hidden[di] > 0 && <Text style={[styles.more, { color: deep }, !!img && styles.moreOnPhoto]}>+{hidden[di]}</Text>}
              </TouchableOpacity>
            )
          })}
          {/* 일정 막대: 여러 날 일정은 칸을 가로질러 이어진다. 누르는 건 아래 날짜 칸이 받는다 */}
          {bars.map(b => (
            <View
              key={b.key}
              pointerEvents="none"
              style={[styles.bar, {
                left: `${(b.col / 7) * 100}%`, width: `${(b.span / 7) * 100}%`,
                top: BARS_TOP + b.lane * (barH + 1), height: barH,
              }]}
            >
              <View style={[styles.barFill, { backgroundColor: soft }, b.opens && styles.barOpens, b.closes && styles.barCloses]}>
                <Text style={[styles.barText, { color: deep, lineHeight: barH }]} numberOfLines={1} ellipsizeMode="clip">{b.title}</Text>
              </View>
            </View>
          ))}
        </View>
      ))}
    </>
  )
}

export default memo(MonthGrid)

const styles = StyleSheet.create({
  weekRow: { flexDirection: 'row' },
  dayCell: { flex: 1, alignItems: 'center', paddingTop: DAY_CELL_PAD_TOP, paddingHorizontal: 1, overflow: 'hidden' },
  dayCircle: { width: DAY_NUM_H, height: DAY_NUM_H, borderRadius: DAY_NUM_H / 2, alignItems: 'center', justifyContent: 'center' },
  dayNum: { fontFamily: FONTS.semi, fontSize: 15 },
  milestonePill: { position: 'absolute', left: 4, bottom: 4, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, backgroundColor: '#fff' },
  milestoneText: { fontFamily: FONTS.bold, fontSize: 11 },
  bar: { position: 'absolute' },
  barFill: { flex: 1, paddingHorizontal: 4, overflow: 'hidden' },
  barOpens: { marginLeft: 2, borderTopLeftRadius: 5, borderBottomLeftRadius: 5 },
  barCloses: { marginRight: 2, borderTopRightRadius: 5, borderBottomRightRadius: 5 },
  barText: { fontFamily: FONTS.semi, fontSize: 11 },
  more: { position: 'absolute', top: 6, right: 2, fontFamily: FONTS.bold, fontSize: 10 },
  moreOnPhoto: { right: 6, color: '#fff', textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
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
})
