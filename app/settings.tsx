import React, { useCallback, useEffect, useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Switch, Alert, ActivityIndicator } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import type { UserIdentity } from '@supabase/supabase-js'
import {
  SOCIAL_PROVIDERS, getIdentities, linkSocial, providerLabel, unlinkSocial,
  type SocialProvider,
} from '../src/lib/socialAuth'
import { authApi } from '../src/lib/api'
import { syncWidgetData } from '../src/lib/widgetSync'
import { clearChatBackground, setLeavingCouple, useAuthStore, useCoupleStore, useThemeStore } from '../src/store'
import type { MenuSettings } from '../src/types'
import { COLORS, FONTS, THEMES } from '../src/theme'

const MENUS: { key: keyof MenuSettings; label: string }[] = [
  { key: 'showBucketList', label: '버킷리스트' },
  { key: 'showChat', label: '대화' },
  { key: 'showMap', label: '지도' },
]

const LOST_DATA = '함께 쓰던 일정·사진·버킷리스트·대화가 모두 영구 삭제돼요. 상대방도 더 이상 볼 수 없어요.\n\n삭제한 데이터는 되돌릴 수 없어요.'

// 설정: 사용할 화면 / 로그인 방법 / 계정
export default function SettingsScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { deep, bg } = THEMES[useThemeStore(s => s.themeKey)]
  const { user, signOut } = useAuthStore()
  const { couple, updateMenuSettings } = useCoupleStore()
  const [savingMenu, setSavingMenu] = useState<string | null>(null)
  const [identities, setIdentities] = useState<UserIdentity[] | null>(null)
  const [linking, setLinking] = useState<string | null>(null)
  const [leaving, setLeaving] = useState<'couple' | 'account' | null>(null)

  const loadIdentities = useCallback(async () => {
    try {
      setIdentities(await getIdentities())
    } catch (e: any) {
      setIdentities([])
      Alert.alert('로그인 방법을 불러오지 못했어요', e.message)
    }
  }, [])
  useEffect(() => { loadIdentities() }, [loadIdentities])

  const toggleMenu = async (key: keyof MenuSettings, value: boolean) => {
    setSavingMenu(key)
    try {
      await updateMenuSettings({ [key]: value })
    } catch (e: any) {
      Alert.alert('저장하지 못했어요', e.message)
    } finally {
      setSavingMenu(null)
    }
  }

  // ── 로그인 방법: 연결해두면 어느 것으로 로그인해도 같은 계정으로 들어온다 ──
  const link = async (provider: SocialProvider) => {
    setLinking(provider)
    try {
      if (await linkSocial(provider)) {
        await loadIdentities()
        Alert.alert('연결 완료', `이제 ${providerLabel(provider)}로도 이 계정에 로그인할 수 있어요.`)
      }
    } catch (e: any) {
      Alert.alert('연결하지 못했어요', e.message)
    } finally {
      setLinking(null)
    }
  }

  const unlink = (identity: UserIdentity) => {
    const name = providerLabel(identity.provider)
    Alert.alert(`${name} 연결을 해제할까요?`, `${name}로는 더 이상 이 계정에 로그인할 수 없어요.`, [
      { text: '취소', style: 'cancel' },
      {
        text: '해제', style: 'destructive', onPress: async () => {
          setLinking(identity.provider)
          try {
            await unlinkSocial(identity)
            await loadIdentities()
          } catch (e: any) {
            Alert.alert('해제하지 못했어요', e.message)
          } finally {
            setLinking(null)
          }
        },
      },
    ])
  }

  // ── 계정 ──
  const confirmSignOut = () =>
    Alert.alert('로그아웃할까요?', undefined, [
      { text: '취소', style: 'cancel' },
      {
        text: '로그아웃', style: 'destructive', onPress: async () => {
          try {
            await signOut()
            router.replace('/login')
          } catch (e: any) {
            Alert.alert('로그아웃하지 못했어요', e.message)
          }
        },
      },
    ])

  // 되돌릴 수 없는 일은 두 번 확인한다
  const confirmTwice = (title: string, message: string, again: string, action: string, run: () => void) =>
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

  // 성공하면 app/_layout.tsx가 커플 연결 화면으로 보낸다
  const disconnect = async () => {
    setLeaving('couple')
    try {
      await useCoupleStore.getState().disconnect()
    } catch (e: any) {
      Alert.alert('연동을 끊지 못했어요', e.message)
    } finally {
      setLeaving(null)
    }
  }

  // 계정 삭제 (App Store 심사 5.1.1(v)) — 서버에서 전부 지운다
  const deleteAccount = async () => {
    const userId = user?.id
    setLeaving('account')
    setLeavingCouple(true)
    try {
      await authApi.deleteAccount()
      if (userId) await clearChatBackground(userId)
      useCoupleStore.getState().reset()
      useAuthStore.setState({ user: null, isAuthenticated: false })
      await syncWidgetData(null).catch(() => {})
      router.replace('/login')
      Alert.alert('계정 삭제 완료', '그동안 우리의 날을 이용해주셔서 고마워요.')
    } catch (e: any) {
      Alert.alert('삭제하지 못했어요', e.message)
    } finally {
      setLeavingCouple(false)
      setLeaving(null)
    }
  }

  const canUnlink = (identities?.length ?? 0) > 1

  return (
    <View style={[styles.flex1, { backgroundColor: bg, paddingTop: insets.top }]}>
      <TouchableOpacity style={styles.header} onPress={() => router.back()} accessibilityLabel="뒤로">
        <Ionicons name="chevron-back" size={26} color={COLORS.ink} />
        <Text style={styles.headerTitle}>설정</Text>
      </TouchableOpacity>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        {couple && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>사용할 화면</Text>
            {MENUS.map(({ key, label }) => (
              <View key={key} style={styles.row}>
                <Text style={styles.rowText}>{label}</Text>
                <Switch
                  value={couple.menu_settings?.[key] ?? true}
                  onValueChange={value => toggleMenu(key, value)}
                  disabled={savingMenu === key}
                  trackColor={{ false: '#E7DADF', true: deep }}
                  thumbColor="#fff"
                  accessibilityLabel={label}
                />
              </View>
            ))}
            <Text style={styles.hint}>끄면 상대방 화면에서도 함께 숨겨져요</Text>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>로그인 방법</Text>
          {SOCIAL_PROVIDERS.map(p => {
            const linked = identities?.find(i => i.provider === p.id)
            return (
              <View key={p.id} style={styles.row}>
                <Text style={styles.rowText}>{p.name}</Text>
                {identities === null || linking === p.id ? <ActivityIndicator color={deep} />
                  : linked ? (
                    <View style={styles.linked}>
                      <Text style={styles.value}>연결됨</Text>
                      {canUnlink && (
                        <TouchableOpacity onPress={() => unlink(linked)} disabled={!!linking} hitSlop={10}>
                          <Text style={[styles.value, styles.underline]}>해제</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : (
                    <TouchableOpacity onPress={() => link(p.id)} disabled={!!linking} hitSlop={10}>
                      <Text style={[styles.action, { color: deep }]}>연결하기</Text>
                    </TouchableOpacity>
                  )}
              </View>
            )
          })}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>계정</Text>
          <TouchableOpacity style={styles.row} onPress={confirmSignOut} disabled={!!leaving}>
            <Text style={styles.rowText}>로그아웃</Text>
          </TouchableOpacity>
          {couple && (
            <TouchableOpacity
              style={styles.row}
              disabled={!!leaving}
              onPress={() => confirmTwice('커플 연동 끊기', `연동을 끊으면 ${LOST_DATA}`, '정말 연동을 끊을까요?', '연동 끊기', disconnect)}
            >
              <Text style={[styles.rowText, styles.danger]}>커플 연동 끊기</Text>
              {leaving === 'couple' ? <ActivityIndicator color={COLORS.sub} /> : <Ionicons name="chevron-forward" size={18} color={COLORS.faint} />}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.row}
            disabled={!!leaving}
            onPress={() => confirmTwice('계정 삭제', `계정을 삭제하면 커플 연결이 끊기고, ${LOST_DATA}`, '정말 삭제할까요?', '계정 삭제', deleteAccount)}
          >
            <Text style={[styles.rowText, styles.danger]}>계정 삭제</Text>
            {leaving === 'account' ? <ActivityIndicator color={COLORS.sub} /> : <Ionicons name="chevron-forward" size={18} color={COLORS.faint} />}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 56, paddingHorizontal: 14 },
  headerTitle: { fontFamily: FONTS.bold, fontSize: 20, color: COLORS.ink },
  section: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 12 },
  sectionTitle: { fontFamily: FONTS.semi, fontSize: 14, color: COLORS.sub, marginBottom: 2 },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: COLORS.line },
  rowText: { fontFamily: FONTS.medium, fontSize: 17, color: COLORS.ink },
  danger: { color: COLORS.danger },
  linked: { flexDirection: 'row', gap: 14 },
  value: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub },
  underline: { textDecorationLine: 'underline' },
  action: { fontFamily: FONTS.bold, fontSize: 15 },
  hint: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.sub, marginTop: 10 },
})
