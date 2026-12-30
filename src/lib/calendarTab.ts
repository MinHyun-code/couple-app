import type { CalendarEvent, Couple, User } from '../types'
import type { CalendarTab } from '../theme'
import { getUserName } from './userName'

// 이 일정이 어느 캘린더에 속하는지. owner_id가 없으면 "우리" 일정
export function inCalendarTab(event: Pick<CalendarEvent, 'owner_id'>, tab: CalendarTab, userId?: string): boolean {
  if (tab === 'us') return !event.owner_id
  if (tab === 'me') return !!event.owner_id && event.owner_id === userId
  return !!event.owner_id && event.owner_id !== userId
}

// 두 사람의 이름: 서로 정해준 별칭 → 프로필 이름
export function coupleNames(couple: Couple | null, user: User | null, partner: User | null) {
  const isUser1 = couple?.user1_id === user?.id
  const mine = isUser1 ? couple?.nickname_for_user1 : couple?.nickname_for_user2
  const theirs = isUser1 ? couple?.nickname_for_user2 : couple?.nickname_for_user1
  return {
    me: mine ?? getUserName(user) ?? '나',
    partner: theirs ?? getUserName(partner) ?? '상대방',
  }
}

// 날짜 문자열(yyyy-MM-dd) → 그날 0시 (기기 시간대). new Date('yyyy-MM-dd')는 UTC라 하루 밀릴 수 있다
export function parseDay(date: string): Date {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}
