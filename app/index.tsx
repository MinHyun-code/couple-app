import { useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { View } from 'react-native'
import { LAUNCH_BG } from '../src/components/LaunchScreen'
import { useAuthStore, useCoupleStore } from '../src/store'

export default function Index() {
  const router = useRouter()
  const { isAuthenticated, isLoading, user } = useAuthStore()
  const { couple, loadCouple } = useCoupleStore()
  const [coupleChecked, setCoupleChecked] = useState(false)

  useEffect(() => {
    if (isLoading || !isAuthenticated || !user) return
    loadCouple(user.id).finally(() => setCoupleChecked(true))
  }, [isAuthenticated, isLoading, user])

  useEffect(() => {
    if (isLoading) return
    if (!isAuthenticated) {
      router.replace('/login')
      return
    }
    if (!coupleChecked) return
    if (!couple) {
      router.replace('/couple-connect')
    } else {
      router.replace('/(tabs)')
    }
  }, [isAuthenticated, isLoading, coupleChecked, couple])

  // 이 동안은 app/_layout.tsx 의 LaunchScreen 이 위에 떠 있다
  return <View style={{ flex: 1, backgroundColor: LAUNCH_BG }} />
}
