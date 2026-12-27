import React, { useState } from 'react'
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ActivityIndicator, Alert, ScrollView
} from 'react-native'
import { useRouter } from 'expo-router'
import * as AppleAuthentication from 'expo-apple-authentication'
import type { User as AuthUser } from '@supabase/supabase-js'
import { authApi, userApi } from '../lib/api'
import { supabase } from '../lib/supabase'
import { SOCIAL_PROVIDERS, signInWithSocial, type SocialProvider } from '../lib/socialAuth'
import { useAuthStore } from '../store'
import { FONT_HEADING } from '../theme'

type Mode = 'login' | 'signup'

// 소셜 제공자마다 이름이 담기는 메타데이터 키가 달라서 순서대로 찾는다
const metaName = (u: AuthUser) => {
  const m = u.user_metadata ?? {}
  return ((m.full_name ?? m.name ?? m.nickname ?? m.preferred_username) as string | undefined) || null
}

export default function LoginScreen() {
  const router = useRouter()
  const setUser = useAuthStore(s => s.setUser)
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [loading, setLoading] = useState(false)
  const [socialLoading, setSocialLoading] = useState<SocialProvider | null>(null)
  // 기존 이메일 계정용 — 소셜 계정 연결이 끝나면 제거 예정
  const [showEmail, setShowEmail] = useState(false)

  // 로그인 직후: 프로필 확인(없으면 생성) → 스토어에 저장 → 시작 화면으로
  const finishLogin = async (user: AuthUser) => {
    let profile = await userApi.getProfile(user.id)
    if (!profile) {
      if (!user.email) throw new Error('이메일 제공에 동의해야 가입할 수 있어요.')
      profile = await userApi.createProfile(user.id, user.email, metaName(user))
    }
    setUser(profile)
    router.replace('/')
  }

  const handleSocial = async (provider: SocialProvider) => {
    if (socialLoading) return
    setSocialLoading(provider)
    try {
      const ok = await signInWithSocial(provider)
      if (!ok) return // 사용자가 로그인 창을 닫음
      const { data: { user } } = await supabase.auth.getUser()
      if (user) await finishLogin(user)
    } catch (e: any) {
      Alert.alert('로그인 실패', e.message)
    } finally {
      setSocialLoading(null)
    }
  }

  const handleSubmit = async () => {
    if (!email || !password) return Alert.alert('이메일과 비밀번호를 입력해주세요.')
    if (mode === 'signup' && !displayName) return Alert.alert('이름을 입력해주세요.')

    setLoading(true)
    try {
      if (mode === 'signup') {
        const authData = await authApi.signUp(email, password, displayName)
        // 이메일 확인 불필요 설정이면 session이 즉시 발급됨 → 바로 프로필 생성
        if (authData.user && authData.session) {
          await userApi.createProfile(authData.user.id, authData.user.email!, displayName)
        }
        Alert.alert('가입 완료!', '이메일을 확인해 인증을 완료해주세요.')
        setMode('login')
      } else {
        const { user } = await authApi.signIn(email, password)
        if (user) await finishLogin(user)
      }
    } catch (e: any) {
      Alert.alert('오류', e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
        {/* 로고 */}
        <View style={styles.logoArea}>
          <Text style={styles.logoEmoji}>💑</Text>
          <Text style={styles.logoTitle}>우리의 날</Text>
          <Text style={styles.logoSub}>우리만의 특별한 공간</Text>
        </View>

        {/* 소셜 로그인 */}
        <View style={styles.socialList}>
          {SOCIAL_PROVIDERS.map(p => p.id === 'apple' ? (
            // Apple 버튼은 Apple 디자인 가이드에 맞춘 공식 버튼을 쓴다
            <View key={p.id} style={socialLoading ? styles.dimmed : undefined} pointerEvents={socialLoading ? 'none' : 'auto'}>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={12}
                style={styles.appleBtn}
                onPress={() => handleSocial('apple')}
              />
            </View>
          ) : (
            <TouchableOpacity
              key={p.id}
              style={[styles.socialBtn, { backgroundColor: p.bg }, p.border && { borderWidth: 1, borderColor: p.border }]}
              onPress={() => handleSocial(p.id)}
              disabled={!!socialLoading}
              activeOpacity={0.8}
            >
              {socialLoading === p.id
                ? <ActivityIndicator color={p.fg} />
                : (
                  <>
                    <Text style={[styles.socialMark, { color: p.fg }]}>{p.mark}</Text>
                    <Text style={[styles.socialText, { color: p.fg }]}>{p.name}로 계속하기</Text>
                  </>
                )}
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity onPress={() => setShowEmail(v => !v)} style={styles.emailToggle}>
          <Text style={styles.emailToggleText}>{showEmail ? '이메일 로그인 닫기' : '기존 이메일 계정으로 로그인'}</Text>
        </TouchableOpacity>

        {showEmail && <>
        {/* 탭 */}
        <View style={styles.tabRow}>
          {(['login', 'signup'] as Mode[]).map(m => (
            <TouchableOpacity key={m} onPress={() => setMode(m)} style={[styles.tab, mode === m && styles.tabActive]}>
              <Text style={[styles.tabText, mode === m && styles.tabTextActive]}>
                {m === 'login' ? '로그인' : '회원가입'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* 입력 폼 */}
        <View style={styles.form}>
          {mode === 'signup' && (
            <TextInput
              style={styles.input}
              placeholder="이름"
              value={displayName}
              onChangeText={setDisplayName}
              placeholderTextColor="#aaa"
            />
          )}
          <TextInput
            style={styles.input}
            placeholder="이메일"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholderTextColor="#aaa"
          />
          <TextInput
            style={styles.input}
            placeholder="비밀번호"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholderTextColor="#aaa"
          />

          <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={loading}>
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.buttonText}>{mode === 'login' ? '로그인' : '회원가입'}</Text>
            }
          </TouchableOpacity>
        </View>
        </>}

        <TouchableOpacity onPress={() => router.push('/privacy' as any)} style={styles.privacyLink}>
          <Text style={styles.privacyText}>
            계속하면 <Text style={styles.privacyUnderline}>개인정보처리방침</Text>에 동의하는 것으로 봐요.
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const PINK = '#FF6B9D'

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  inner: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 48 },
  logoArea: { alignItems: 'center', marginBottom: 40 },
  socialList: { gap: 10 },
  socialBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, paddingVertical: 15, gap: 8, minHeight: 52,
  },
  appleBtn: { width: '100%', height: 52 },
  dimmed: { opacity: 0.5 },
  socialMark: { fontSize: 16, fontWeight: '800', width: 20, textAlign: 'center' },
  socialText: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700' },
  emailToggle: { alignSelf: 'center', paddingVertical: 18, marginBottom: 4 },
  emailToggleText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#aaa', textDecorationLine: 'underline' },
  privacyLink: { alignSelf: 'center', paddingVertical: 12, marginTop: 12 },
  privacyText: { fontFamily: FONT_HEADING, fontSize: 12, color: '#bbb', textAlign: 'center' },
  privacyUnderline: { textDecorationLine: 'underline' },
  logoEmoji: { fontSize: 64, marginBottom: 8 },
  logoTitle: { fontFamily: FONT_HEADING, fontSize: 28, color: PINK, marginBottom: 4 },
  logoSub: { fontFamily: FONT_HEADING, fontSize: 16, color: '#aaa' },
  tabRow: { flexDirection: 'row', backgroundColor: '#f5f5f5', borderRadius: 12, marginBottom: 24, padding: 4 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  tabActive: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, elevation: 2 },
  tabText: { fontFamily: FONT_HEADING, fontSize: 17, color: '#999', fontWeight: '500' },
  tabTextActive: { fontFamily: FONT_HEADING, color: PINK, fontWeight: '700' },
  form: { gap: 12 },
  input: {
    fontFamily: FONT_HEADING, borderWidth: 1.5, borderColor: '#ececec', borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    fontSize: 17, color: '#333', backgroundColor: '#fafafa'
  },
  button: {
    backgroundColor: PINK, borderRadius: 12,
    paddingVertical: 16, alignItems: 'center', marginTop: 8
  },
  buttonText: { fontFamily: FONT_HEADING, color: '#fff', fontSize: 16, fontWeight: '700' },
})
