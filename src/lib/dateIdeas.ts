import type { DateCategory } from '../types'

export const DATE_CATEGORIES: { key: DateCategory; label: string }[] = [
  { key: 'restaurant', label: '맛집' },
  { key: 'travel', label: '여행' },
  { key: 'activity', label: '액티비티' },
  { key: 'movie', label: '영화' },
  { key: 'home', label: '홈데이트' },
  { key: 'other', label: '기타' },
]

export const categoryLabel = (key: DateCategory) => DATE_CATEGORIES.find(c => c.key === key)?.label ?? '기타'

// 붙여넣은 글에서 링크만 꺼낸다. 링크가 아니면 null
export function parseLink(text: string): string | null {
  const found = text.trim().match(/(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?/i)?.[0]
  if (!found) return null
  return /^https?:\/\//i.test(found) ? found : `https://${found}`
}
