import { differenceInCalendarDays, format } from 'date-fns'
import { parseDay } from './calendarTab'

// 사귄 날이 1일째
export function daysTogether(anniversary: string | null | undefined, today = new Date()): number | null {
  if (!anniversary) return null
  return differenceInCalendarDays(today, parseDay(anniversary)) + 1
}

export type Milestone = { label: string; date: string; daysLeft: number }

// 오늘 포함 앞으로 가장 가까운 기념일 (100일 단위 또는 N주년, 같은 날이면 주년 우선)
export function nextMilestone(anniversary: string | null | undefined, today = new Date()): Milestone | null {
  const days = daysTogether(anniversary, today)
  if (!anniversary || days === null) return null
  const start = parseDay(anniversary)

  const n = Math.max(1, Math.ceil(days / 100)) * 100
  const hundredth = new Date(start.getFullYear(), start.getMonth(), start.getDate() + n - 1)

  let year = Math.max(1, today.getFullYear() - start.getFullYear())
  const yearly = (y: number) => new Date(start.getFullYear() + y, start.getMonth(), start.getDate())
  if (differenceInCalendarDays(yearly(year), today) < 0) year++

  const toHundred = differenceInCalendarDays(hundredth, today)
  const toYear = differenceInCalendarDays(yearly(year), today)
  return toYear <= toHundred
    ? { label: `${year}주년`, date: format(yearly(year), 'yyyy-MM-dd'), daysLeft: toYear }
    : { label: `${n}일`, date: format(hundredth, 'yyyy-MM-dd'), daysLeft: toHundred }
}

export const daysLeftText = (n: number) => (n === 0 ? '오늘이에요' : n === 1 ? '내일이에요' : `${n}일 남았어요`)
