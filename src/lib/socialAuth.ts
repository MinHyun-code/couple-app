import { Platform } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import * as Linking from 'expo-linking'
import * as AppleAuthentication from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import type { UserIdentity } from '@supabase/supabase-js'
import { supabase } from './supabase'

// ============================================================
// 소셜 로그인 (Apple · 카카오 · 네이버 · 구글)
// - Apple은 iOS 전용. 웹 창 대신 기기의 Apple 로그인 시트로 ID 토큰을 받아 signInWithIdToken으로 넘긴다
//   (App Store 심사 4.8: 다른 소셜 로그인을 쓰면 Apple 로그인도 함께 제공해야 함)
//   Supabase > Authentication > Providers > Apple의 Client IDs에 com.together.ourdays
//   (Expo Go로 테스트할 땐 host.exp.Exponent도) 등록 필요
// - Supabase OAuth를 시스템 로그인 창(ASWebAuthenticationSession)으로 열고, 돌아온 URL에서 세션을 꺼낸다.
// - Expo Go(exp://…/--/auth/callback)와 빌드(coupleapp://auth/callback) 모두 같은 코드로 동작.
// - 네이버는 Supabase 기본 제공자가 아니라 커스텀 OAuth 제공자 'custom:naver'
//   (사용자 정보는 supabase/functions/naver-userinfo가 표준 형식으로 바꿔서 전달)
//
// 통합 로그인: Supabase는 이메일이 같으면 자동으로 같은 계정으로 합치고,
// 이메일이 다르면 로그인한 상태에서 linkSocial()로 직접 연결해야 한다 (프로필 → 설정 → 로그인 방법).
// ============================================================

WebBrowser.maybeCompleteAuthSession()

export type SocialProvider = 'apple' | 'kakao' | 'custom:naver' | 'google'

// 네이버는 Supabase에 custom:naver 제공자를 등록하고 naver-userinfo 함수를 배포한 뒤 true로 바꾼다.
// 그 전에는 눌러도 로그인되지 않으므로 버튼을 숨긴다
const NAVER_READY = false
// 구글도 Supabase > Authentication > Providers에서 켠 뒤 true로 바꾼다
const GOOGLE_READY = false

export const SOCIAL_PROVIDERS: {
  id: SocialProvider
  name: string
  bg: string
  fg: string
  border?: string
}[] = [
  ...(Platform.OS === 'ios'
    ? [{ id: 'apple' as const, name: 'Apple', bg: '#000000', fg: '#FFFFFF' }]
    : []),
  { id: 'kakao', name: '카카오', bg: '#FEE500', fg: '#191919' },
  ...(NAVER_READY ? [{ id: 'custom:naver' as const, name: '네이버', bg: '#03C75A', fg: '#FFFFFF' }] : []),
  ...(GOOGLE_READY ? [{ id: 'google' as const, name: '구글', bg: '#FFFFFF', fg: '#333333', border: '#DADCE0' }] : []),
]

// identity.provider 값('kakao', 'custom:naver', 'google', 'email') → 화면 표시 이름
export function providerLabel(provider: string) {
  if (provider === 'email') return '이메일'
  return SOCIAL_PROVIDERS.find(p => p.id === provider)?.name ?? provider
}

const redirectTo = () => Linking.createURL('auth/callback')

// 콜백 URL의 ?query 와 #hash 파라미터를 모두 읽는다 (PKCE면 code, implicit면 토큰이 옴)
function parseCallbackParams(url: string) {
  const params: Record<string, string> = {}
  const add = (part?: string) => {
    if (part) new URLSearchParams(part).forEach((v, k) => { params[k] = v })
  }
  const [beforeHash, hash] = url.split('#')
  add(beforeHash.split('?')[1])
  add(hash)
  return params
}

function friendlyError(message: string) {
  if (/already linked|identity_already_exists/i.test(message)) {
    return '이 계정은 이미 다른 사용자에게 연결돼 있어요.'
  }
  if (/manual linking is disabled|manual_linking_disabled/i.test(message)) {
    return '계정 연결 기능이 꺼져 있어요. Supabase 설정에서 Manual linking을 켜주세요.'
  }
  if (/provider is not enabled|Unsupported provider/i.test(message)) {
    return '아직 준비되지 않은 로그인 방법이에요.'
  }
  return message
}

// 로그인 창을 열고, 성공하면 세션을 저장한다. 사용자가 창을 닫으면 false.
async function runAuthSession(authUrl: string): Promise<boolean> {
  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectTo())
  if (result.type !== 'success') return false

  const p = parseCallbackParams(result.url)
  if (p.error || p.error_code) {
    throw new Error(friendlyError(p.error_description ?? p.error ?? p.error_code))
  }
  if (p.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(p.code)
    if (error) throw new Error(friendlyError(error.message))
    return true
  }
  if (p.access_token && p.refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token })
    if (error) throw new Error(friendlyError(error.message))
    return true
  }
  throw new Error('로그인 결과를 받지 못했어요. 다시 시도해주세요.')
}

// Apple 로그인 시트를 띄워 ID 토큰을 받는다. 사용자가 취소하면 null.
// nonce: 원문은 Supabase에, SHA-256 해시는 Apple에 보내서 토큰 재사용을 막는다
async function appleCredential() {
  const rawNonce = Crypto.randomUUID()
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce)
  try {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    })
    if (!cred.identityToken) throw new Error('Apple 로그인 정보를 받지 못했어요. 다시 시도해주세요.')
    // 이름은 처음 로그인할 때 한 번만 온다
    const fullName = [cred.fullName?.familyName, cred.fullName?.givenName].filter(Boolean).join('') || null
    return { token: cred.identityToken, nonce: rawNonce, fullName }
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return null
    throw e
  }
}

async function signInWithApple(): Promise<boolean> {
  const cred = await appleCredential()
  if (!cred) return false
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: cred.token, nonce: cred.nonce })
  if (error) throw new Error(friendlyError(error.message))
  // 프로필 이름으로 쓰이도록 메타데이터에 저장 (userApi.ensureProfile이 full_name을 읽음)
  if (cred.fullName) await supabase.auth.updateUser({ data: { full_name: cred.fullName } })
  return true
}

// 소셜 계정으로 로그인 (처음이면 가입)
export async function signInWithSocial(provider: SocialProvider): Promise<boolean> {
  if (provider === 'apple') return signInWithApple()
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: redirectTo(), skipBrowserRedirect: true },
  })
  if (error) throw new Error(friendlyError(error.message))
  return runAuthSession(data.url)
}

// 로그인한 계정에 소셜 계정을 추가로 연결 (Supabase Auth > Manual linking 필요)
export async function linkSocial(provider: SocialProvider): Promise<boolean> {
  if (provider === 'apple') {
    const cred = await appleCredential()
    if (!cred) return false
    const { error } = await supabase.auth.linkIdentity({ provider: 'apple', token: cred.token, nonce: cred.nonce })
    if (error) throw new Error(friendlyError(error.message))
    return true
  }
  const { data, error } = await supabase.auth.linkIdentity({
    provider,
    options: { redirectTo: redirectTo(), skipBrowserRedirect: true },
  })
  if (error) throw new Error(friendlyError(error.message))
  return runAuthSession(data.url)
}

export async function getIdentities(): Promise<UserIdentity[]> {
  const { data, error } = await supabase.auth.getUserIdentities()
  if (error) throw error
  return data.identities
}

// 연결 해제 (로그인 방법이 2개 이상일 때만 Supabase가 허용)
export async function unlinkSocial(identity: UserIdentity) {
  const { error } = await supabase.auth.unlinkIdentity(identity)
  if (error) throw new Error(friendlyError(error.message))
}
