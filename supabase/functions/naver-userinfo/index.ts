// ============================================================
// 네이버 로그인용 UserInfo 변환 함수
//
// Supabase 커스텀 OAuth 제공자(custom:naver)의 "UserInfo URL"로 등록해서 쓴다.
// Supabase Auth가 네이버 access token을 Authorization: Bearer 헤더로 보내면,
// 네이버 회원 프로필 API(/v1/nid/me)를 대신 호출해
//   { resultcode, message, response: { id, email, ... } }  (네이버 형식)
// → { sub, email, email_verified, name, picture }          (표준 OIDC 형식)
// 으로 바꿔 돌려준다.
//
// 배포: npx supabase functions deploy naver-userinfo --no-verify-jwt --project-ref <프로젝트 ref>
//   (--no-verify-jwt 필수: 호출하는 쪽이 Supabase JWT가 아니라 네이버 토큰을 보낸다)
// ============================================================

const NAVER_ME = 'https://openapi.naver.com/v1/nid/me'

type NaverMe = {
  resultcode?: string
  message?: string
  response?: {
    id?: string
    email?: string
    name?: string
    nickname?: string
    profile_image?: string
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })

Deno.serve(async (req) => {
  const auth = req.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return json({ error: 'missing_token' }, 401)

  let me: NaverMe | null = null
  try {
    const res = await fetch(NAVER_ME, { headers: { Authorization: auth } })
    me = await res.json()
  } catch {
    return json({ error: 'naver_unreachable' }, 502)
  }

  const r = me?.response
  if (me?.resultcode !== '00' || !r?.id) {
    return json({ error: 'invalid_token', message: me?.message ?? null }, 401)
  }

  const email = r.email ?? null
  const name = r.name ?? r.nickname ?? null
  return json({
    sub: r.id,
    email,
    // @naver.com 주소만 네이버가 소유를 보장하므로 검증된 이메일로 취급한다.
    // (검증된 이메일이어야 Supabase가 같은 이메일의 기존 계정과 자동으로 합친다.
    //  다른 도메인을 검증됨으로 보내면 남의 이메일로 기존 계정에 들어가는 위험이 생김)
    email_verified: typeof email === 'string' && email.toLowerCase().endsWith('@naver.com'),
    name,
    full_name: name,
    nickname: r.nickname ?? null,
    picture: r.profile_image ?? null,
    avatar_url: r.profile_image ?? null,
  })
})
