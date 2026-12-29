// 커플 공간 삭제 공용 코드 (delete-account, delete-couple에서 사용)
// 이 파일을 고치면 두 함수를 모두 다시 배포해야 한다.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

// 폴더 안 파일을 전부 지운다 (list는 한 번에 최대 1000개라 빌 때까지 반복)
export async function removeFolder(admin: SupabaseClient, bucket: string, folder: string) {
  for (let i = 0; i < 20; i++) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000 })
    if (error) throw new Error(`${bucket}/${folder} 목록 조회 실패: ${error.message}`)
    if (!data?.length) return
    const { error: rmError } = await admin.storage.from(bucket).remove(data.map(f => `${folder}/${f.name}`))
    if (rmError) throw new Error(`${bucket}/${folder} 삭제 실패: ${rmError.message}`)
    if (data.length < 1000) return
  }
}

// 커플 공간을 통째로 지운다.
// Storage 사진은 DB CASCADE로 지워지지 않으므로 일정 기록이 있을 때 먼저 지우고,
// couples 행을 지워 일정·사진 기록·버킷리스트·채팅·캐릭터를 CASCADE로 지운다.
export async function deleteCouples(admin: SupabaseClient, coupleIds: string[]) {
  for (const coupleId of coupleIds) {
    // 한 번에 최대 1000행만 오므로 나눠서 끝까지 읽는다
    const pageSize = 1000
    for (let from = 0; ; from += pageSize) {
      const { data: events, error } = await admin
        .from('calendar_events')
        .select('id')
        .eq('couple_id', coupleId)
        .order('id')
        .range(from, from + pageSize - 1)
      if (error) throw error
      for (const ev of events ?? []) await removeFolder(admin, 'event-images', ev.id)
      if ((events?.length ?? 0) < pageSize) break
    }

    const { error } = await admin.from('couples').delete().eq('id', coupleId)
    if (error) throw error
  }
}
