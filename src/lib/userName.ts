import type { User as AuthUser } from '@supabase/supabase-js'
import type { User } from '../types'

type NameSource = Pick<User, 'display_name' | 'email'> | null | undefined

// Apple '나의 이메일 가리기'로 만들어진 중계 주소 (앞부분이 x7k2abc 같은 무작위 문자)
export const isPrivateRelayEmail = (email?: string | null) =>
  !!email && email.toLowerCase().endsWith('@privaterelay.appleid.com')

const emailPrefix = (email?: string | null) => email?.split('@')[0] || null

// 화면에 보여줄 이름: 프로필 이름 → 이메일 앞부분. 중계 주소의 무작위 문자는 이름으로 쓰지 않는다
export function getUserName(user: NameSource): string | null {
  const name = user?.display_name?.trim() || emailPrefix(user?.email)
  if (!name || (isPrivateRelayEmail(user?.email) && name === emailPrefix(user?.email))) return null
  return name
}

// 가입 트리거(handle_new_user)가 이름을 못 받아 이메일 앞부분으로 채운 상태인지
export const hasPlaceholderName = (user: Pick<User, 'display_name' | 'email'>) =>
  !user.display_name?.trim() || user.display_name === emailPrefix(user.email)

// 소셜 제공자마다 이름이 담기는 메타데이터 키가 달라서 순서대로 찾는다
export function getMetaName(user: AuthUser): string | null {
  const m = user.user_metadata ?? {}
  return ((m.full_name ?? m.name ?? m.nickname ?? m.preferred_username) as string | undefined) || null
}
