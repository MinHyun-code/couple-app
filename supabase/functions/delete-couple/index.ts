// ============================================================
// 커플 연동 끊기: 커플 공간을 통째로 영구 삭제한다
//
// 앱에서 supabase.functions.invoke('delete-couple', { body: { coupleId } })로 호출한다.
// 호출한 사용자가 그 커플의 당사자일 때만 지운다.
//
// 지우는 것: 일정·사진(파일 포함)·버킷리스트·채팅·캐릭터·기념일·별칭
// 남는 것: 두 사람의 계정과 프로필
//
// 배포: npx supabase functions deploy delete-couple --project-ref <프로젝트 ref>
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js@2'
import { deleteCouples } from '../_shared/coupleData.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return json({ error: '로그인이 필요해요.' }, 401)

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: { user }, error: userError } = await userClient.auth.getUser()
  if (userError || !user) return json({ error: '로그인 정보가 올바르지 않아요.' }, 401)

  const body = await req.json().catch(() => null)
  const coupleId = body?.coupleId
  if (typeof coupleId !== 'string' || !coupleId) return json({ error: '커플 정보가 없어요.' }, 400)

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })

  try {
    const { data: couple, error } = await admin
      .from('couples')
      .select('id, user1_id, user2_id')
      .eq('id', coupleId)
      .maybeSingle()
    if (error) throw error
    // 상대방이 먼저 끊어서 이미 지워진 경우
    if (!couple) return json({ ok: true })
    if (couple.user1_id !== user.id && couple.user2_id !== user.id) {
      return json({ error: '내 커플만 연동을 끊을 수 있어요.' }, 403)
    }

    await deleteCouples(admin, [couple.id])
    return json({ ok: true })
  } catch (e) {
    console.error('delete-couple failed', user.id, coupleId, e)
    return json({ error: '연동을 끊는 중 문제가 생겼어요. 잠시 후 다시 시도해주세요.' }, 500)
  }
})
