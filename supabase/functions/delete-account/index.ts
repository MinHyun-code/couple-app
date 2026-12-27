// ============================================================
// 계정 삭제 (App Store 심사 5.1.1(v): 앱 안에서 계정 삭제 가능해야 함)
//
// 앱에서 supabase.functions.invoke('delete-account')로 호출한다.
// 호출한 사용자 본인의 계정만 지운다 (Authorization 헤더의 Supabase JWT로 확인).
//
// 지우는 것
//   1. 내가 속한 모든 커플 공간 (상대방과 함께 쓰던 일정·사진·버킷리스트·채팅·캐릭터 포함)
//      → couples 행을 지우면 ON DELETE CASCADE로 딸린 데이터가 같이 지워진다
//   2. Storage: 그 커플 일정에 올린 사진(event-images/<일정 id>/…), 내 프로필 사진(avatars/<내 id>/…)
//   3. auth.users 계정 → public.users 프로필은 CASCADE로 같이 지워진다
// 상대방 계정은 남고, 다음에 앱을 열면 커플 연결 화면으로 간다.
//
// 배포: npx supabase functions deploy delete-account --project-ref <프로젝트 ref>
//   (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY는 Supabase가 자동으로 넣어준다)
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js@2'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

// 폴더 안 파일을 전부 지운다 (list는 한 번에 최대 1000개라 빌 때까지 반복)
async function removeFolder(admin: ReturnType<typeof createClient>, bucket: string, folder: string) {
  for (let i = 0; i < 20; i++) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000 })
    if (error) throw new Error(`${bucket}/${folder} 목록 조회 실패: ${error.message}`)
    if (!data?.length) return
    const { error: rmError } = await admin.storage.from(bucket).remove(data.map(f => `${folder}/${f.name}`))
    if (rmError) throw new Error(`${bucket}/${folder} 삭제 실패: ${rmError.message}`)
    if (data.length < 1000) return
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return json({ error: '로그인이 필요해요.' }, 401)

  // 1) 호출한 사용자 확인
  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: { user }, error: userError } = await userClient.auth.getUser()
  if (userError || !user) return json({ error: '로그인 정보가 올바르지 않아요.' }, 401)

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })

  try {
    // 2) 내가 속한 커플 (pending·separated 포함)
    const { data: couples, error: coupleError } = await admin
      .from('couples')
      .select('id')
      .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
    if (coupleError) throw coupleError
    const coupleIds = (couples ?? []).map(c => c.id)

    if (coupleIds.length) {
      // 3) 커플 일정에 올린 사진 파일 삭제 (DB 행은 CASCADE로 지워지지만 Storage 파일은 직접 지워야 함)
      const { data: events, error: eventError } = await admin
        .from('calendar_events')
        .select('id')
        .in('couple_id', coupleIds)
      if (eventError) throw eventError
      for (const ev of events ?? []) await removeFolder(admin, 'event-images', ev.id)

      // 4) 커플 공간 삭제 → 일정·사진 기록·버킷리스트·채팅·캐릭터 CASCADE
      const { error: delCoupleError } = await admin.from('couples').delete().in('id', coupleIds)
      if (delCoupleError) throw delCoupleError
    }

    // 5) 프로필 사진
    await removeFolder(admin, 'avatars', user.id)

    // 6) 계정 삭제 → public.users CASCADE
    const { error: delUserError } = await admin.auth.admin.deleteUser(user.id)
    if (delUserError) throw delUserError

    return json({ ok: true })
  } catch (e) {
    console.error('delete-account failed', user.id, e)
    return json({ error: '계정 삭제 중 문제가 생겼어요. 잠시 후 다시 시도해주세요.' }, 500)
  }
})
