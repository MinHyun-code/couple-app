import { Alert } from 'react-native'
import { authApi } from './api'
import { syncWidgetData } from './widgetSync'
import { clearChatBackground, setLeavingCouple, useAuthStore, useCoupleStore } from '../store'

// 로그아웃·계정 삭제. 설정 화면과 커플 연결 화면이 같이 쓴다
// (App Store 심사 5.1.1(v): 커플 연결 전에도 앱 안에서 계정을 삭제할 수 있어야 함)

export const confirmSignOut = (onDone: () => void) =>
  Alert.alert('로그아웃할까요?', undefined, [
    { text: '취소', style: 'cancel' },
    {
      text: '로그아웃', style: 'destructive', onPress: async () => {
        try {
          await useAuthStore.getState().signOut()
          onDone()
        } catch (e: any) {
          Alert.alert('로그아웃하지 못했어요', e.message)
        }
      },
    },
  ])

// 되돌릴 수 없는 일은 두 번 확인한다
export const confirmTwice = (title: string, message: string, again: string, action: string, run: () => void) =>
  Alert.alert(title, message, [
    { text: '취소', style: 'cancel' },
    {
      text: '계속', style: 'destructive', onPress: () =>
        Alert.alert(again, '이 작업은 되돌릴 수 없어요.', [
          { text: '취소', style: 'cancel' },
          { text: action, style: 'destructive', onPress: run },
        ]),
    },
  ])

// 서버에서 전부 지우고 기기에 남은 정보도 정리한다. 지웠으면 true
export async function deleteAccount(): Promise<boolean> {
  const userId = useAuthStore.getState().user?.id
  setLeavingCouple(true)
  try {
    await authApi.deleteAccount()
    if (userId) await clearChatBackground(userId)
    useCoupleStore.getState().reset()
    useAuthStore.setState({ user: null, isAuthenticated: false })
    await syncWidgetData(null).catch(() => {})
    return true
  } catch (e: any) {
    Alert.alert('삭제하지 못했어요', e.message)
    return false
  } finally {
    setLeavingCouple(false)
  }
}

export const showDeleted = () => Alert.alert('계정 삭제 완료', '그동안 오리로그를 이용해주셔서 고마워요.')
