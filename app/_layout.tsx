import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { Stack, useRouter, useSegments } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useFonts } from 'expo-font'
import * as Notifications from 'expo-notifications'
import { supabase } from '../src/lib/supabase'
import { useAuthStore, useCoupleStore } from '../src/store'
import { userApi } from '../src/lib/api'
import LaunchScreen from '../src/components/LaunchScreen'
import { registerForPushNotificationsAsync, resolveNotificationRoute, scheduleMilestoneNotifications } from '../src/lib/notifications'

// 멈춘 시작 화면은 LaunchScreen 이 준비되면 직접 숨긴다
SplashScreen.preventAutoHideAsync().catch(() => {})
SplashScreen.setOptions({ fade: false })

// 로그인한 유저의 Expo 푸시 토큰을 발급받아 DB에 최신 상태로 저장 (기기/앱 재설치 시 토큰이 바뀔 수 있음)
async function syncPushToken(userId: string, currentToken?: string | null) {
  const token = await registerForPushNotificationsAsync()
  if (token && token !== currentToken) {
    try { await userApi.updateProfile(userId, { push_token: token }) } catch {}
  }
  // 첫 설치 시 알림 권한이 방금 허용됐을 수 있으므로 권한 요청 뒤에 기념일 알림도 다시 예약
  scheduleMilestoneNotifications(useCoupleStore.getState().couple?.anniversary ?? null)
}

export default function RootLayout() {
  const { setUser } = useAuthStore()
  const { loadCouple } = useCoupleStore()
  const router = useRouter()
  // app/index.tsx 가 로그인·커플 확인을 마치고 다른 화면으로 보내면 로딩 끝
  const loaded = (useSegments() as string[]).length > 0
  const [launching, setLaunching] = useState(true)
  const endLaunch = useCallback(() => setLaunching(false), [])
  const anniversary = useCoupleStore(s => s.couple?.anniversary ?? null)

  // 사귄 날이 설정/변경(상대방 변경 포함, 실시간 구독)되거나 로그아웃되면 기념일 알림 다시 예약
  useEffect(() => {
    scheduleMilestoneNotifications(anniversary)
  }, [anniversary])

  // 연동이 끊기면(내가 끊었든 상대방이 끊었든) 열려 있던 화면을 닫고 커플 연결 화면으로
  const coupleId = useCoupleStore(s => s.couple?.id ?? null)
  const prevCoupleId = useRef<string | null>(null)
  useEffect(() => {
    const ended = prevCoupleId.current && !coupleId
    prevCoupleId.current = coupleId
    if (!ended || !useAuthStore.getState().isAuthenticated) return
    if (router.canDismiss()) router.dismissAll()
    router.replace('/couple-connect')
  }, [coupleId])

  // 백그라운드에 있는 동안 상대방이 연동을 끊었을 수 있으므로 앱으로 돌아올 때 다시 확인
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      const userId = useAuthStore.getState().user?.id
      if (state === 'active' && userId && useCoupleStore.getState().couple) loadCouple(userId).catch(() => {})
    })
    return () => sub.remove()
  }, [])

  useFonts({
    'Pretendard-Medium': require('../assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('../assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('../assets/fonts/Pretendard-Bold.otf'),
    'Pretendard-ExtraBold': require('../assets/fonts/Pretendard-ExtraBold.otf'),
  })

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        try {
          const profile = await userApi.ensureProfile(session.user)
          setUser(profile)
          await loadCouple(session.user.id)
          syncPushToken(profile.id, profile.push_token)
        } catch {
          setUser(null)
        }
      } else {
        setUser(null)
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null)
        useCoupleStore.getState().reset()
      }
      if (event === 'SIGNED_IN' && session?.user) {
        try {
          const profile = await userApi.ensureProfile(session.user)
          setUser(profile)
          await loadCouple(session.user.id)
          syncPushToken(profile.id, profile.push_token)
        } catch {
          setUser(null)
        }
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // 알림을 탭해서 앱을 열었을 때 해당 화면으로 이동
  useEffect(() => {
    const goToNotification = (data: unknown) => {
      const route = resolveNotificationRoute(data)
      if (route) setTimeout(() => router.push(route as any), 300)
    }

    // 앱이 완전히 종료된 상태에서 알림을 탭해 콜드 스타트로 열린 경우
    Notifications.getLastNotificationResponseAsync().then(response => {
      if (response) goToNotification(response.notification.request.content.data)
    })

    // 앱이 백그라운드/포그라운드에 떠 있는 상태에서 알림을 탭한 경우
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      goToNotification(response.notification.request.content.data)
    })

    return () => subscription.remove()
  }, [])

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="couple-connect" />
        <Stack.Screen name="event/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="media/[eventId]" options={{ presentation: 'fullScreenModal' }} />
      </Stack>
      {launching && <LaunchScreen ready={loaded} onDone={endLaunch} />}
    </GestureHandlerRootView>
  )
}
