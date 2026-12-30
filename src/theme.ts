// Pretendard는 굵기별 파일을 쓴다. 굵기는 fontWeight 대신 아래 이름으로 고른다
// (글꼴 파일을 직접 지정한 상태에서 fontWeight를 같이 쓰면 기기마다 다르게 보임)
export const FONTS = {
  medium: 'Pretendard-Medium',
  semi: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
  extra: 'Pretendard-ExtraBold',
} as const
export const FONT = FONTS.medium
export const FONT_HEADING = FONTS.semi
export const PINK = '#FF6B9D'

// 테마 색과 상관없이 어디서나 쓰는 색
export const COLORS = {
  ink: '#3D2C3B',      // 본문·제목
  body: '#5B4A54',     // 긴 글
  sub: '#8A7A84',      // 보조 설명
  faint: '#C9BDB8',    // 화살표, 비활성
  line: '#F1E6EA',     // 구분선
  field: '#F7F1F3',    // 입력 칸 바탕
  danger: '#C0392B',
} as const

export type ThemeKey = 'pink' | 'green' | 'blue' | 'purple' | 'coral' | 'mint'

export const THEMES: Record<ThemeKey, { label: string; color: string; soft: string; deep: string; bg: string; emoji: string }> = {
  pink:   { label: '핑크',  color: '#FF6B9D', soft: '#FFE0EB', deep: '#C23A6A', bg: '#FFF8FA', emoji: '🩷' },
  green:  { label: '그린',  color: '#03C75A', soft: '#D4F5E2', deep: '#028A3E', bg: '#F3FDF7', emoji: '💚' },
  blue:   { label: '블루',  color: '#4A90E2', soft: '#DDE9F9', deep: '#2E65B0', bg: '#F4F8FF', emoji: '💙' },
  purple: { label: '퍼플',  color: '#A29BFE', soft: '#EBE9FE', deep: '#6C5CE7', bg: '#F7F6FF', emoji: '💜' },
  coral:  { label: '코랄',  color: '#FF7675', soft: '#FFE0DF', deep: '#C23A39', bg: '#FFF7F7', emoji: '🧡' },
  mint:   { label: '민트',  color: '#00B894', soft: '#D0F5EC', deep: '#007A62', bg: '#F2FDFB', emoji: '🩵' },
}

// 캘린더 3개: 나 / 상대 / 우리
export type CalendarTab = 'me' | 'partner' | 'us'
export type TabColors = { color: string; soft: string; deep: string }

const BLUE: TabColors = { color: '#3F7FD6', soft: '#E3EEFC', deep: '#2B6CC4' }
const VIOLET: TabColors = { color: '#8C7BD8', soft: '#ECE8FB', deep: '#5B49B0' }
const ORANGE: TabColors = { color: '#EE8A3C', soft: '#FFEBD9', deep: '#CC561A' }
const TEAL: TabColors = { color: '#2FA79B', soft: '#DDF3F0', deep: '#1B756C' }

// "우리"는 테마 색, 나와 상대는 고정 색. 테마 색과 비슷하면 구분되도록 다른 색으로 바꾼다
export function calendarColors(themeKey: ThemeKey): Record<CalendarTab, TabColors> {
  const { color, soft, deep } = THEMES[themeKey]
  return {
    me: themeKey === 'blue' ? VIOLET : BLUE,
    partner: themeKey === 'coral' ? TEAL : ORANGE,
    us: { color, soft, deep },
  }
}

// 두 색 섞기 (#RRGGBB). ratio만큼 b 쪽으로 간다
export function mixColor(a: string, b: string, ratio: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return '#' + [0, 1, 2]
    .map(i => Math.round(at(a, i) + (at(b, i) - at(a, i)) * ratio).toString(16).padStart(2, '0'))
    .join('')
}

// 지도: 다녀온 횟수가 많을수록 진한 색 [1번, 2~3번, 4번 이상]
export const visitShades = (themeKey: ThemeKey): [string, string, string] => {
  const { color, deep } = THEMES[themeKey]
  return [mixColor(color, '#FFFFFF', 0.6), mixColor(color, '#FFFFFF', 0.2), mixColor(color, deep, 0.45)]
}
export const visitLevel = (count: number) => (count <= 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : 3)
