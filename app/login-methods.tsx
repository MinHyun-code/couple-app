import React, { useCallback, useEffect, useState } from 'react'
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  Alert, ActivityIndicator, Platform, StatusBar,
} from 'react-native'
import { useRouter } from 'expo-router'
import type { UserIdentity } from '@supabase/supabase-js'
import {
  SOCIAL_PROVIDERS, getIdentities, linkSocial, providerLabel, unlinkSocial,
  type SocialProvider,
} from '../src/lib/socialAuth'
import { useThemeStore } from '../src/store'
import { FONT_HEADING, THEMES } from '../src/theme'

const TOP_PAD = Platform.OS === 'ios' ? 56 : (StatusBar.currentHeight ?? 0) + 12

// 로그인 연결 관리: 지금 계정에 카카오·네이버·구글을 연결해두면 어느 것으로 로그인해도 같은 계정으로 들어온다
export default function LoginMethodsScreen() {
  const router = useRouter()
  const primary = THEMES[useThemeStore(s => s.themeKey)].color
  const [identities, setIdentities] = useState<UserIdentity[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setIdentities(await getIdentities())
    } catch (e: any) {
      Alert.alert('불러오기 실패', e.message)
      setIdentities([])
    }
  }, [])

  useEffect(() => { load() }, [load])

  const identityOf = (provider: string) => identities?.find(i => i.provider === provider)
  const emailIdentity = identityOf('email')
  const canUnlink = (identities?.length ?? 0) > 1

  const handleLink = async (provider: SocialProvider) => {
    setBusy(provider)
    try {
      const ok = await linkSocial(provider)
      if (ok) {
        await load()
        Alert.alert('연결 완료', `이제 ${providerLabel(provider)}로도 이 계정에 로그인할 수 있어요.`)
      }
    } catch (e: any) {
      Alert.alert('연결 실패', e.message)
    } finally {
      setBusy(null)
    }
  }

  const handleUnlink = (identity: UserIdentity) => {
    const name = providerLabel(identity.provider)
    Alert.alert(`${name} 연결 해제`, `${name}로는 더 이상 이 계정에 로그인할 수 없어요.`, [
      { text: '취소' },
      {
        text: '해제', style: 'destructive', onPress: async () => {
          setBusy(identity.provider)
          try {
            await unlinkSocial(identity)
            await load()
          } catch (e: any) {
            Alert.alert('해제 실패', e.message)
          } finally {
            setBusy(null)
          }
        },
      },
    ])
  }

  const identityEmail = (i?: UserIdentity) => (i?.identity_data?.email as string | undefined) ?? null

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: TOP_PAD }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>로그인 연결 관리</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.desc}>
          연결해 둔 방법 중 어느 것으로 로그인해도 같은 계정(같은 커플 데이터)으로 들어와요.
        </Text>

        {identities === null ? (
          <ActivityIndicator color={primary} style={{ marginTop: 32 }} />
        ) : (
          <View style={styles.list}>
            {SOCIAL_PROVIDERS.map(p => {
              const linked = identityOf(p.id)
              return (
                <View key={p.id} style={styles.row}>
                  <View style={[styles.badge, { backgroundColor: p.bg }, p.border && { borderWidth: 1, borderColor: p.border }]}>
                    <Text style={[styles.badgeText, { color: p.fg }]}>{p.mark}</Text>
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>{p.name}</Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {linked ? (identityEmail(linked) ?? '연결됨') : '연결 안 됨'}
                    </Text>
                  </View>
                  {busy === p.id ? (
                    <ActivityIndicator color={primary} />
                  ) : linked ? (
                    canUnlink && (
                      <TouchableOpacity onPress={() => handleUnlink(linked)} disabled={!!busy}>
                        <Text style={styles.unlinkText}>해제</Text>
                      </TouchableOpacity>
                    )
                  ) : (
                    <TouchableOpacity
                      onPress={() => handleLink(p.id)}
                      disabled={!!busy}
                      style={[styles.linkBtn, { backgroundColor: primary }]}
                    >
                      <Text style={styles.linkText}>연결</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )
            })}

            {emailIdentity && (
              <View style={styles.row}>
                <View style={[styles.badge, { backgroundColor: '#F2F2F2' }]}>
                  <Text style={[styles.badgeText, { color: '#888' }]}>@</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>이메일·비밀번호</Text>
                  <Text style={styles.rowSub} numberOfLines={1}>{identityEmail(emailIdentity) ?? '연결됨'}</Text>
                </View>
              </View>
            )}
          </View>
        )}

        {emailIdentity && (
          <Text style={styles.note}>
            이메일·비밀번호 로그인은 곧 없어질 예정이에요. 소셜 계정을 하나 이상 연결해 두세요.
          </Text>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 14,
    borderBottomWidth: 1, borderColor: '#f0f0f0',
  },
  backBtn: { padding: 4, minWidth: 40 },
  backIcon: { fontSize: 32, color: '#333', lineHeight: 36 },
  headerTitle: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#222' },
  body: { padding: 24, gap: 20 },
  desc: { fontFamily: FONT_HEADING, fontSize: 15, color: '#888', lineHeight: 22 },
  list: { gap: 4 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingVertical: 14, borderBottomWidth: 1, borderColor: '#f5f5f5',
  },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 16, fontWeight: '800' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#333' },
  rowSub: { fontFamily: FONT_HEADING, fontSize: 13, color: '#aaa' },
  linkBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  linkText: { fontFamily: FONT_HEADING, fontSize: 14, fontWeight: '700', color: '#fff' },
  unlinkText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#bbb', textDecorationLine: 'underline' },
  note: { fontFamily: FONT_HEADING, fontSize: 13, color: '#bbb', lineHeight: 19 },
})
