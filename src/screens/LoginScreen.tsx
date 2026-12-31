import React, { useState } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, Image,
  StyleSheet, ActivityIndicator, Alert, ScrollView, useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import * as AppleAuthentication from 'expo-apple-authentication'
import type { User as AuthUser } from '@supabase/supabase-js'
import { authApi, userApi } from '../lib/api'
import { supabase } from '../lib/supabase'
import { SOCIAL_PROVIDERS, signInWithSocial, type SocialProvider } from '../lib/socialAuth'
import { useAuthStore } from '../store'
import { COLORS, FONTS, THEMES } from '../theme'
import BottomSheet from '../components/BottomSheet'
import SocialIcon from '../components/SocialIcon'

type Mode = 'login' | 'signup'

// 앱 아이콘 그림(1024×1024)에서 두 사람이 있는 부분만 잘라서 보여준다
const ART = { size: 1024, left: 130, top: 240, width: 760, height: 530 }

function CoupleArt({ width }: { width: number }) {
  const scale = width / ART.width
  return (
    <View style={{ width, height: ART.height * scale, overflow: 'hidden' }}>
      <Image
        source={require('../assets/app-icon.png')}
        style={{
          position: 'absolute', left: -ART.left * scale, top: -ART.top * scale,
          width: ART.size * scale, height: ART.size * scale,
        }}
        accessible
        accessibilityLabel="마주 보는 두 사람과 하트 그림"
      />
    </View>
  )
}

export default function LoginScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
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
    setUser(await userApi.ensureProfile(user))
    setShowEmail(false)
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

  const isLogin = mode === 'login'

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.inner, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 12 }]}
        bounces={false}
      >
        <View style={styles.hero}>
          {/* 작은 화면에서는 그림을 줄여 버튼까지 한 화면에 보이게 한다 */}
          <CoupleArt width={Math.min(296, width - 80, height * 0.35)} />
          <Text style={styles.title}>우리의 날</Text>
          <Text style={styles.tagline}>사소한 하루도, 특별한 추억으로</Text>
        </View>

        {/* 소셜 로그인 */}
        <View style={styles.socialList}>
          {SOCIAL_PROVIDERS.map(p => p.id === 'apple' ? (
            // Apple 버튼은 Apple 디자인 가이드에 맞춘 공식 버튼을 쓴다
            <View key={p.id} style={socialLoading ? styles.dimmed : undefined} pointerEvents={socialLoading ? 'none' : 'auto'}>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={16}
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
              accessibilityRole="button"
              accessibilityLabel={`${p.name}로 계속하기`}
            >
              {socialLoading === p.id
                ? <ActivityIndicator color={p.fg} />
                : (
                  <>
                    <SocialIcon provider={p.id} color={p.fg} />
                    <Text style={[styles.socialText, { color: p.fg }]}>{p.name}로 계속하기</Text>
                  </>
                )}
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          onPress={() => { setMode('login'); setShowEmail(true) }}
          disabled={!!socialLoading}
          style={styles.textBtn}
          accessibilityRole="button"
        >
          <Text style={styles.textBtnText}>기존 이메일 계정으로 로그인</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push('/privacy' as any)} style={styles.privacyLink} accessibilityRole="link">
          <Text style={styles.privacyText}>
            계속하면 <Text style={styles.privacyUnderline}>개인정보처리방침</Text>에 동의하는 것으로 봐요.
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* 이메일 로그인·회원가입 */}
      <BottomSheet visible={showEmail} onClose={() => { if (!loading) setShowEmail(false) }}>
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={styles.sheetScroll}>
          <Text style={styles.sheetTitle}>{isLogin ? '이메일로 로그인' : '이메일로 회원가입'}</Text>
          {!isLogin && (
            <>
              <Text style={styles.label}>이름</Text>
              <TextInput
                style={styles.input}
                placeholder="이름"
                accessibilityLabel="이름"
                value={displayName}
                onChangeText={setDisplayName}
                placeholderTextColor={COLORS.sub}
              />
            </>
          )}
          <Text style={styles.label}>이메일</Text>
          <TextInput
            style={styles.input}
            placeholder="이메일 주소"
            accessibilityLabel="이메일"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            placeholderTextColor={COLORS.sub}
          />
          <Text style={styles.label}>비밀번호</Text>
          <TextInput
            style={styles.input}
            placeholder="비밀번호"
            accessibilityLabel="비밀번호"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholderTextColor={COLORS.sub}
          />
          <TouchableOpacity style={styles.submit} onPress={handleSubmit} disabled={loading} accessibilityRole="button">
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.submitText}>{isLogin ? '로그인' : '회원가입'}</Text>}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setMode(isLogin ? 'signup' : 'login')}
            disabled={loading}
            style={styles.textBtn}
            accessibilityRole="button"
          >
            <Text style={styles.textBtnText}>{isLogin ? '이메일로 회원가입' : '이미 계정이 있어요'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  // 배경은 앱 아이콘 그림의 바탕색과 같아야 그림 경계가 보이지 않는다
  container: { flex: 1, backgroundColor: '#FBF4EE' },
  inner: { flexGrow: 1, paddingHorizontal: 24 },
  hero: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 24 },
  title: { fontFamily: FONTS.extra, fontSize: 34, lineHeight: 42, color: '#5A4336', marginTop: 28 },
  tagline: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 24, color: '#7A6255', marginTop: 8 },
  socialList: { gap: 10 },
  socialBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 16, minHeight: 52, gap: 8,
  },
  appleBtn: { width: '100%', height: 52 },
  dimmed: { opacity: 0.5 },
  socialText: { fontFamily: FONTS.semi, fontSize: 16 },
  textBtn: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, marginTop: 10 },
  textBtnText: { fontFamily: FONTS.semi, fontSize: 14, color: COLORS.body },
  privacyLink: { alignSelf: 'center', paddingVertical: 10 },
  privacyText: { fontFamily: FONTS.medium, fontSize: 12, lineHeight: 18, color: '#6F5F69', textAlign: 'center' },
  privacyUnderline: { textDecorationLine: 'underline' },
  sheetScroll: { flexGrow: 0 },
  sheetTitle: { fontFamily: FONTS.extra, fontSize: 22, lineHeight: 30, color: COLORS.ink, marginTop: 8, marginBottom: 2 },
  label: { fontFamily: FONTS.semi, fontSize: 13, color: COLORS.body, marginTop: 16, marginBottom: 6 },
  input: {
    fontFamily: FONTS.medium, fontSize: 16, color: COLORS.ink, height: 52,
    borderRadius: 14, paddingHorizontal: 16, backgroundColor: COLORS.field,
  },
  submit: {
    height: 54, borderRadius: 16, marginTop: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: THEMES.pink.deep,
  },
  submitText: { fontFamily: FONTS.semi, fontSize: 16, color: '#fff' },
})
