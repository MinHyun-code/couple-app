import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { parseDay } from './calendarTab'
import type { CalendarEvent } from '../types'

type Dates = Pick<CalendarEvent, 'event_date' | 'end_date'>

// 일정의 마지막 날. 종료일이 없으면(또는 시작일보다 빠르면) 하루짜리
export const lastDay = (e: Dates) => (e.end_date && e.end_date > e.event_date ? e.end_date : e.event_date)

// 이 날짜가 일정 기간 안에 있는지
export const coversDay = (e: Dates, date: string) => e.event_date <= date && date <= lastDay(e)

// "3월 3일 ~ 5일". 올해가 아니면 연도를 붙인다
export function shortRange(start: string, end: string) {
  const s = parseDay(start), t = parseDay(end)
  const from = format(s, s.getFullYear() === new Date().getFullYear() ? 'M월 d일' : 'yyyy년 M월 d일')
  if (end <= start) return from
  const to = s.getFullYear() !== t.getFullYear() ? 'yyyy년 M월 d일' : s.getMonth() !== t.getMonth() ? 'M월 d일' : 'd일'
  return `${from} ~ ${format(t, to)}`
}

// 하루면 "2026년 3월 3일 (화)", 여러 날이면 "3월 3일 ~ 5일"
export const eventDateLabel = (e: Dates) =>
  lastDay(e) > e.event_date ? shortRange(e.event_date, lastDay(e)) : format(parseDay(e.event_date), 'yyyy년 M월 d일 (E)', { locale: ko })

export type CalendarItem = { key: string; title: string; start: string; end: string }
export type WeekBar = {
  key: string; title: string
  lane: number; col: number; span: number
  opens: boolean; closes: boolean // 실제 시작·끝인지 (아니면 다른 주나 다른 줄로 이어짐)
}

// 한 주의 일정을 줄(lane)에 나눠 담는다. 줄이 모자란 날은 hidden에 센다.
// days: 그 주의 날짜 7개 (이 달이 아닌 칸은 null), items: 시작일 순
export function layoutWeek(items: CalendarItem[], days: (string | null)[], lanes: number): { bars: WeekBar[]; hidden: number[] } {
  const used = Array.from({ length: lanes }, () => days.map(d => d === null))
  const hidden = days.map(() => 0)
  const bars: WeekBar[] = []
  for (const item of items) {
    const inside = days.map(d => d !== null && item.start <= d && d <= item.end)
    let col = 0
    while (col < days.length) {
      if (!inside[col]) { col++; continue }
      const lane = used.findIndex(row => !row[col])
      if (lane === -1) { hidden[col++]++; continue }
      const from = col
      while (col < days.length && inside[col] && !used[lane][col]) used[lane][col++] = true
      bars.push({
        key: `${item.key}-${from}`, title: item.title, lane, col: from, span: col - from,
        opens: days[from] === item.start, closes: days[col - 1] === item.end,
      })
    }
  }
  return { bars, hidden }
}
