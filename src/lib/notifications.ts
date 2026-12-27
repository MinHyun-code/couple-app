import * as Notifications from 'expo-notifications'
import Constants from 'expo-constants'
import { Platform } from 'react-native'

// 앱이 포그라운드에 떠 있을 때도 알림 배너를 보여준다
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

// 알림을 탭했을 때 어디로 이동할지 구분하기 위한 타입
export type NotificationData =
  | { type: 'event'; id: string }
  | { type: 'date_idea'; id: string }
  | { type: 'reel'; id: string }
  | { type: 'chat' }
  | { type: 'milestone' }

// 권한 요청 + Expo 푸시 토큰 발급 (시뮬레이터/거부 시 null)
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.DEFAULT,
      })
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync()
    let finalStatus = existingStatus
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync()
      finalStatus = status
    }
    if (finalStatus !== 'granted') return null

    const projectId = Constants.expoConfig?.extra?.eas?.projectId
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId })
    return token
  } catch {
    return null
  }
}

// 상대방에게 푸시 알림 전송 (Expo 푸시 API 직접 호출 — 실패해도 앱 동작에 영향 없도록 무시)
export async function sendPushNotification(pushToken: string, title: string, body: string, data: NotificationData) {
  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ to: pushToken, sound: 'default', title, body, data }),
    })
  } catch {
    // no-op
  }
}

// ── 기념일(100일 단위 · N주년) 로컬 예약 알림 ──
// 서버 없이 각 기기에서 예약하므로 커플 두 사람 모두 자기 폰에서 받는다.
// identifier를 날짜로 고정해서 여러 번 호출해도 중복 예약되지 않는다.
const MILESTONE_PREFIX = 'milestone-'
const MILESTONE_HOUR = 9        // 당일 오전 9시에 알림
const MILESTONE_MAX = 12        // iOS 예약 알림 한도(64개) 고려해 가까운 것만

export async function scheduleMilestoneNotifications(anniversary: string | null) {
  try {
    // 이전에 예약한 기념일 알림 정리 (사귄 날이 바뀌었을 수 있음)
    const scheduled = await Notifications.getAllScheduledNotificationsAsync()
    await Promise.all(
      scheduled
        .filter(n => n.identifier.startsWith(MILESTONE_PREFIX))
        .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier))
    )
    if (!anniversary) return

    const { status } = await Notifications.getPermissionsAsync()
    if (status !== 'granted') return

    const [sy, sm, sd] = anniversary.split('-').map(Number)
    const start = new Date(sy, sm - 1, sd)
    const now = new Date()
    const DAY = 24 * 60 * 60 * 1000

    // 날짜 키 → 알림 정보 (주년이 100일 단위보다 우선)
    const items = new Map<string, { date: Date; title: string; body: string }>()
    const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
    const at9 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), MILESTONE_HOUR)

    // 100일 단위: 사귄 날이 1일째
    for (let n = 100; n <= 100 * 100; n += 100) {
      const d = at9(new Date(sy, sm - 1, sd + n - 1))
      if (d <= now) continue
      items.set(keyOf(d), { date: d, title: `오늘은 우리 ${n}일 💕`, body: `함께한 지 ${n}일째 되는 날이에요. 축하해요!` })
      if (items.size >= MILESTONE_MAX * 2) break
    }
    // N주년
    for (let y = 1; y <= 50; y++) {
      const d = at9(new Date(sy + y, sm - 1, sd))
      if (d <= now) continue
      items.set(keyOf(d), { date: d, title: `오늘은 우리 ${y}주년 🎉`, body: `함께한 지 ${y}년이 되었어요. 축하해요!` })
      if (d.getTime() - start.getTime() > 100 * 100 * DAY) break
    }

    const upcoming = [...items.entries()]
      .sort((a, b) => a[1].date.getTime() - b[1].date.getTime())
      .slice(0, MILESTONE_MAX)

    for (const [key, { date, title, body }] of upcoming) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${MILESTONE_PREFIX}${key}`,
        content: { title, body, sound: 'default', data: { type: 'milestone' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'default' },
      })
    }
  } catch {
    // 알림 예약 실패는 앱 동작에 영향 없도록 무시
  }
}

// 알림 데이터로 이동할 라우트 경로 계산
export function resolveNotificationRoute(data: any): string | null {
  if (!data?.type) return null
  switch (data.type) {
    case 'event': return `/event/${data.id}`
    case 'date_idea': return `/dates?openId=${data.id}`
    case 'reel': return `/dates?openId=${data.id}&openReel=1`
    case 'chat': return `/chat`
    default: return null
  }
}
