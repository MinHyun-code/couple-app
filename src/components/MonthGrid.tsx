import React, { memo, useEffect, useMemo, useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native'
import Reanimated, { FadeIn } from 'react-native-reanimated'
import { Image } from 'expo-image'
import { differenceInCalendarDays } from 'date-fns'
import { SkeletonBlock } from './EventDetailSkeleton'
import { inCalendarTab, parseDay } from '../lib/calendarTab'
import { calendarColors, COLORS, FONTS, THEMES, type CalendarTab, type ThemeKey } from '../theme'
import type { CalendarEvent } from '../types'

export const DAY_CELL_PAD_TOP = 4 // 날짜 칸 안에서 숫자 위 여백 (로딩 스피너 위치 계산에도 사용)
const DAY_NUM_H = 32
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

  // 날짜별 일정 제목과 첫 번째 사진
  const { titles, images } = useMemo(() => {
    const titles: Record<string, string[]> = {}
    const images: DayImages = {}
    for (const e of monthEvents ?? []) {
      if (!inCalendarTab(e, tab, userId)) continue
      ;(titles[e.event_date] ??= []).push(e.title)
      const img = images[e.event_date] ? undefined : e.media?.find(m => m.media_type === 'image')
      if (img) images[e.event_date] = { url: img.url, thumb: img.thumbnail_url }
    }
    return { titles, images }
  }, [monthEvents, tab, userId])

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
      {Array.from({ length: days.length / 7 }, (_, wi) => (
        <View key={wi} style={[styles.weekRow, { height: dayH }]}>
          {days.slice(wi * 7, wi * 7 + 7).map((day, di) => {
            const isToday = !day.otherMonth && day.dateString === today
            const img = !day.otherMonth && images[day.dateString] ? shownImages[day.dateString] : undefined
            const photoPending = !img && !day.otherMonth && !!images[day.dateString]
            const milestone = milestones[day.dateString]
            const labels = day.otherMonth ? [] : [...(milestone ? [milestone] : []), ...(titles[day.dateString] ?? [])]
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
                    {milestone && (
                      <View style={styles.milestonePill}>
                        <Text style={[styles.milestoneText, { color: deep }]} numberOfLines={1}>{milestone}</Text>
                      </View>
                    )}
                  </Reanimated.View>
                ) : (
                  <>
                    <DayNumber day={day} sunday={di === 0 ? sunday : null} today={today} deep={deep} />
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
    </>
  )
}

export default memo(MonthGrid)

const styles = StyleSheet.create({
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
})
