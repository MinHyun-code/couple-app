import type { User as AuthUser } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { getMetaName, hasPlaceholderName } from './userName'
import * as ImageManipulator from 'expo-image-manipulator'
import type {
  User, Couple, CalendarEvent, DateIdea,
  Character, CharacterItem, EventMedia, EquippedItems, Message
} from '../types'

// ============================================================
// AUTH
// ============================================================
export const authApi = {
  signUp: async (email: string, password: string, displayName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: displayName } }
    })
    if (error) throw error
    return data
  },

  signIn: async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  },

  signOut: async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  },

  // 계정 삭제: Edge Function(delete-account)이 커플 공간·사진·계정을 모두 지운다
  deleteAccount: async () => {
    const { data, error } = await supabase.functions.invoke('delete-account', { method: 'POST' })
    if (error) {
      // 함수가 돌려준 한국어 메시지가 있으면 그걸 보여준다
      const body = await (error as any).context?.json?.().catch(() => null)
      throw new Error(body?.error ?? '계정 삭제에 실패했어요. 잠시 후 다시 시도해주세요.')
    }
    if (!data?.ok) throw new Error(data?.error ?? '계정 삭제에 실패했어요.')
    // 서버에서 계정이 지워졌으니 기기에 남은 세션만 정리 (서버 호출이 실패해도 무시)
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  },

  getSession: async () => {
    const { data } = await supabase.auth.getSession()
    return data.session
  },

  getUser: async () => {
    const { data } = await supabase.auth.getUser()
    return data.user
  },
}

// ============================================================
// USER PROFILE
// ============================================================
export const userApi = {
  getProfile: async (userId: string): Promise<User | null> => {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    if (error) throw error
    return data
  },

  createProfile: async (userId: string, email: string, displayName: string | null): Promise<User> => {
    const { data, error } = await supabase
      .from('users')
      .insert({ id: userId, email, display_name: displayName, provider: 'email' })
      .select()
      .single()
    if (error) throw error
    return data
  },

  updateProfile: async (userId: string, updates: Partial<User>) => {
    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', userId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // 로그인한 계정의 프로필을 가져온다 (없으면 생성).
  // Apple은 가입이 끝난 뒤에야 이름을 알 수 있어서 트리거가 이메일 앞부분을 이름으로 넣어둔다
  // → 진짜 이름을 알고 있으면 그걸로 바꾼다
  ensureProfile: async (authUser: AuthUser): Promise<User> => {
    const name = getMetaName(authUser)
    const profile = await userApi.getProfile(authUser.id)
    if (!profile) {
      if (!authUser.email) throw new Error('이메일 제공에 동의해야 가입할 수 있어요.')
      return userApi.createProfile(authUser.id, authUser.email, name)
    }
    if (name && name !== profile.display_name && hasPlaceholderName(profile)) {
      // 이름 저장에 실패해도 로그인은 계속한다 (다음 실행 때 다시 시도)
      return userApi.updateProfile(authUser.id, { display_name: name }).catch(() => profile)
    }
    return profile
  },

  uploadAvatar: async (userId: string, uri: string): Promise<string> => {
    const compressed = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 400 } }],
      { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
    )
    const res = await fetch(compressed.uri)
    const buf = await res.arrayBuffer()
    const path = `${userId}/avatar.jpg`
    const { error } = await supabase.storage.from('avatars').upload(path, buf, { contentType: 'image/jpeg', upsert: true })
    if (error) throw error
    const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path)
    return `${publicUrl}?t=${Date.now()}`
  },
}

// ============================================================
// COUPLE
// ============================================================
export const coupleApi = {
  // 커플 생성 (초대 코드 자동 발급)
  create: async (userId: string): Promise<Couple> => {
    const { data, error } = await supabase
      .from('couples')
      .insert({ user1_id: userId })
      .select()
      .single()
    if (error) throw error
    return data
  },

  // 초대 코드로 연동 — 서버 함수(join_couple, migration 011)가 코드 확인·연결을 한 번에 처리
  // (남의 대기 중인 커플을 조회·수정할 수 없도록 couples 정책은 당사자만 허용)
  joinByCode: async (inviteCode: string): Promise<Couple> => {
    const { data, error } = await supabase.rpc('join_couple', { p_code: inviteCode })
    if (error) throw new Error(error.message || '커플 연동에 실패했어요. 다시 시도해주세요.')
    return data as Couple
  },

  // 내 커플 조회
  getMine: async (userId: string): Promise<Couple | null> => {
    const { data, error } = await supabase
      .from('couples')
      .select(`*, user1:users!couples_user1_id_fkey(*), user2:users!couples_user2_id_fkey(*)`)
      .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw error
    return data
  },

  // 커플 정보 업데이트
  update: async (coupleId: string, updates: Partial<Couple>) => {
    const { data, error } = await supabase
      .from('couples')
      .update(updates)
      .eq('id', coupleId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // 커플 연동 끊기: Edge Function(delete-couple)이 함께 쓰던 데이터와 사진 파일을 모두 지운다
  disconnect: async (coupleId: string) => {
    const { data, error } = await supabase.functions.invoke('delete-couple', { method: 'POST', body: { coupleId } })
    if (error) {
      const body = await (error as any).context?.json?.().catch(() => null)
      throw new Error(body?.error ?? '연동을 끊지 못했어요. 잠시 후 다시 시도해주세요.')
    }
    if (!data?.ok) throw new Error(data?.error ?? '연동을 끊지 못했어요.')
  },

  // 커플 정보 변경 실시간 구독 (메뉴 설정 등 상대방과 공유되는 필드) + 커플 삭제(연동 끊기·계정 삭제) 감지
  subscribeToUpdates: (coupleId: string, onUpdate: (couple: Couple) => void, onDelete: () => void) => {
    return supabase
      .channel(`couples:${coupleId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'couples', filter: `id=eq.${coupleId}` },
        (payload) => onUpdate(payload.new as Couple)
      )
      // DELETE 이벤트는 서버 filter가 적용되지 않아서 id를 직접 비교한다
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'couples' },
        (payload) => { if ((payload.old as Partial<Couple>).id === coupleId) onDelete() }
      )
      .subscribe()
  },
}

// ============================================================
// CALENDAR
// ============================================================

// 일정에 딸린 사진을 사용자가 정한 순서(sort_order, 같으면 올린 순서)로 정렬
// 캘린더 날짜 칸 썸네일은 첫 번째 사진을 쓰므로 "대표 사진"이 됨
const sortEventMedia = <T extends { media?: EventMedia[] }>(event: T): T => ({
  ...event,
  media: event.media
    ? [...event.media].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.created_at.localeCompare(b.created_at))
    : event.media,
})

export const calendarApi = {
  // 월별 일정 조회
  getByMonth: async (coupleId: string, year: number, month: number): Promise<CalendarEvent[]> => {
    const mm = String(month).padStart(2, '0')
    const start = `${year}-${mm}-01`
    const lastDay = new Date(year, month, 0).getDate()
    const end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`

    // 현재 월 일정
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*, media:event_media(*)')
      .eq('couple_id', coupleId)
      .gte('event_date', start)
      .lte('event_date', end)
      .order('event_date', { ascending: true })
    if (error) throw error

    // 매년 반복 기념일 전체 조회 후 클라이언트에서 월 필터 (LIKE는 date 타입에 불안정)
    const { data: recurring } = await supabase
      .from('calendar_events')
      .select('*, media:event_media(*)')
      .eq('couple_id', coupleId)
      .eq('is_recurring', true)

    // 같은 월·다른 연도인 것만 현재 연도로 remapping해서 머지
    // (같은 날 상대의 개인 일정이 있다고 우리 기념일이 가려지지 않게 캘린더별로 비교)
    const dayKey = (date: string, ownerId?: string | null) => `${date}|${ownerId ?? ''}`
    const existingDates = new Set((data ?? []).map(e => dayKey(e.event_date, e.owner_id)))
    const virtualEvents = (recurring ?? [])
      .filter(e => {
        const parts = e.event_date.split('-')
        return parseInt(parts[0]) !== year && parseInt(parts[1]) === month
      })
      .map(e => {
        const remapped = `${year}${e.event_date.slice(4)}`
        const d = new Date(remapped)
        if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== remapped) return null
        if (existingDates.has(dayKey(remapped, e.owner_id))) return null
        return { ...e, event_date: remapped }
      })
      .filter((e): e is CalendarEvent => e !== null)

    return [...(data ?? []), ...virtualEvents]
      .map(sortEventMedia)
      .sort((a, b) => a.event_date.localeCompare(b.event_date))
  },

  // 특정 날짜의 일정 (매년 반복 기념일 포함), 최근에 등록한 순
  getByDate: async (coupleId: string, date: string): Promise<CalendarEvent[]> => {
    const query = () => supabase
      .from('calendar_events')
      .select('*, media:event_media(*), date_idea:date_ideas(*)')
      .eq('couple_id', coupleId)
    const [sameDay, recurring] = await Promise.all([
      query().eq('event_date', date),
      query().eq('is_recurring', true).neq('event_date', date),
    ])
    if (sameDay.error) throw sameDay.error
    if (recurring.error) throw recurring.error
    const yearly = (recurring.data as CalendarEvent[]).filter(e => e.event_date.slice(5) === date.slice(5))
    return [...(sameDay.data as CalendarEvent[]), ...yearly]
      .map(sortEventMedia)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  },

  // 단일 일정 조회 (미디어 + 연결된 버킷리스트 포함)
  getById: async (eventId: string): Promise<CalendarEvent> => {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*, media:event_media(*), date_idea:date_ideas(*)')
      .eq('id', eventId)
      .single()
    if (error) throw error
    return sortEventMedia(data)
  },

  // 오늘부터의 일정 (가까운 순). 매년 반복 기념일은 다음에 돌아오는 날짜로 바꿔서 넣는다
  getUpcoming: async (coupleId: string, today: string): Promise<CalendarEvent[]> => {
    const query = () => supabase.from('calendar_events').select('*').eq('couple_id', coupleId)
    const [coming, recurring] = await Promise.all([
      query().gte('event_date', today).order('event_date', { ascending: true }).limit(100),
      query().eq('is_recurring', true).lt('event_date', today),
    ])
    if (coming.error) throw coming.error
    if (recurring.error) throw recurring.error
    const thisYear = Number(today.slice(0, 4))
    const isRealDate = (date: string) => {
      const [y, m, d] = date.split('-').map(Number)
      return new Date(y, m - 1, d).getDate() === d // 2월 29일은 없는 해가 있다
    }
    const next = (recurring.data as CalendarEvent[]).flatMap(e => {
      for (let year = thisYear; year <= thisYear + 8; year++) {
        const date = `${year}${e.event_date.slice(4)}`
        if (date >= today && isRealDate(date)) return [{ ...e, event_date: date }]
      }
      return []
    })
    return [...(coming.data as CalendarEvent[]), ...next].sort((a, b) => a.event_date.localeCompare(b.event_date))
  },

  // 지역이 설정된 모든 일정 조회 (지도용, 최근 날짜 순)
  getAllWithRegion: async (coupleId: string): Promise<CalendarEvent[]> => {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*, media:event_media(*)')
      .eq('couple_id', coupleId)
      .not('region_code', 'is', null)
      .order('event_date', { ascending: false })
    if (error) throw error
    return (data as CalendarEvent[]).map(sortEventMedia)
  },

  // 버킷리스트별 사진 한 장 (완료한 일 목록에서 사용). 최근 일정의 대표 사진
  getIdeaPhotos: async (coupleId: string): Promise<Record<string, string>> => {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*, media:event_media(*)')
      .eq('couple_id', coupleId)
      .not('date_idea_id', 'is', null)
      .order('event_date', { ascending: false })
    if (error) throw error
    const photos: Record<string, string> = {}
    for (const event of (data as CalendarEvent[]).map(sortEventMedia)) {
      const image = event.media?.find(m => m.media_type === 'image')
      if (event.date_idea_id && image) photos[event.date_idea_id] ??= image.thumbnail_url ?? image.url
    }
    return photos
  },

  // 특정 버킷리스트에 연결된 일정 목록
  getByDateIdea: async (ideaId: string): Promise<CalendarEvent[]> => {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*')
      .eq('date_idea_id', ideaId)
      .order('event_date', { ascending: false })
    if (error) throw error
    return data
  },

  // 일정 생성
  create: async (event: Omit<CalendarEvent, 'id' | 'created_at' | 'media'>): Promise<CalendarEvent> => {
    const { data, error } = await supabase
      .from('calendar_events')
      .insert(event)
      .select()
      .single()
    if (error) {
      // 012 마이그레이션을 실행하기 전에는 개인 일정을 저장할 곳이 없다
      if (event.owner_id && /owner_id/.test(error.message)) {
        throw new Error('개인 캘린더를 쓰려면 Supabase에서 012_calendar_owner.sql을 먼저 실행해주세요.')
      }
      throw error
    }
    return data
  },

  // 일정 수정
  update: async (eventId: string, updates: Partial<CalendarEvent>) => {
    const { data, error } = await supabase
      .from('calendar_events')
      .update(updates)
      .eq('id', eventId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // 일정 삭제 (사진 파일 포함)
  delete: async (eventId: string) => {
    // 일정 기록이 없어지면 사진 파일을 지울 권한도, 찾을 방법도 없어지므로 파일을 먼저 지운다.
    // 일정은 작성자만 삭제할 수 있어서(RLS), 작성자가 아니면 파일도 건드리지 않는다.
    const [{ data: event, error: eventError }, { data: { session } }] = await Promise.all([
      supabase.from('calendar_events').select('created_by').eq('id', eventId).maybeSingle(),
      supabase.auth.getSession(),
    ])
    if (eventError) throw eventError
    if (event && event.created_by === session?.user.id) {
      const bucket = supabase.storage.from('event-images')
      const { data: files, error: listError } = await bucket.list(eventId, { limit: 1000 })
      if (listError) throw listError
      if (files?.length) {
        const { error: removeError } = await bucket.remove(files.map(f => `${eventId}/${f.name}`))
        if (removeError) throw removeError
      }
    }

    const { error } = await supabase
      .from('calendar_events')
      .delete()
      .eq('id', eventId)
    if (error) throw error
  },
}

// ============================================================
// DATE IDEAS
// ============================================================
export const dateApi = {
  getById: async (ideaId: string): Promise<DateIdea | null> => {
    const { data, error } = await supabase
      .from('date_ideas')
      .select('*')
      .eq('id', ideaId)
      .maybeSingle()
    if (error) throw error
    return data
  },

  getAll: async (coupleId: string): Promise<DateIdea[]> => {
    const { data, error } = await supabase
      .from('date_ideas')
      .select('*')
      .eq('couple_id', coupleId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data
  },

  getByStatus: async (coupleId: string, status: DateIdea['status']): Promise<DateIdea[]> => {
    const { data, error } = await supabase
      .from('date_ideas')
      .select('*')
      .eq('couple_id', coupleId)
      .eq('status', status)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data
  },

  getUncompleted: async (coupleId: string): Promise<DateIdea[]> => {
    const { data, error } = await supabase
      .from('date_ideas')
      .select('*')
      .eq('couple_id', coupleId)
      .in('status', ['wishlist', 'planned'])
      .order('created_at', { ascending: false })
    if (error) throw error
    return data
  },

  create: async (idea: Omit<DateIdea, 'id' | 'created_at'>): Promise<DateIdea> => {
    const { data, error } = await supabase
      .from('date_ideas')
      .insert(idea)
      .select()
      .single()
    if (error) throw error
    return data
  },

  update: async (ideaId: string, updates: Partial<DateIdea>) => {
    const { data, error } = await supabase
      .from('date_ideas')
      .update(updates)
      .eq('id', ideaId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // 완료 처리
  complete: async (ideaId: string) => {
    const { data, error } = await supabase
      .from('date_ideas')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', ideaId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // 완료 취소: 원래 상태로 되돌린다
  uncomplete: async (ideaId: string, status: DateIdea['status'] = 'wishlist') =>
    dateApi.update(ideaId, { status: status === 'completed' ? 'wishlist' : status, completed_at: null }),

  delete: async (ideaId: string) => {
    const { error } = await supabase.from('date_ideas').delete().eq('id', ideaId)
    if (error) throw error
  },
}

// ============================================================
// CHARACTER
// ============================================================
export const characterApi = {
  getMine: async (coupleId: string, userId: string): Promise<Character | null> => {
    const { data, error } = await supabase
      .from('characters')
      .select('*')
      .eq('couple_id', coupleId)
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    return data
  },

  getCouple: async (coupleId: string): Promise<Character[]> => {
    const { data, error } = await supabase
      .from('characters')
      .select('*')
      .eq('couple_id', coupleId)
    if (error) throw error
    return data
  },

  create: async (coupleId: string, userId: string, name: string): Promise<Character> => {
    const { data, error } = await supabase
      .from('characters')
      .insert({ couple_id: coupleId, user_id: userId, name })
      .select()
      .single()
    if (error) throw error
    return data
  },

  updateEquipped: async (characterId: string, items: EquippedItems) => {
    const { data, error } = await supabase
      .from('characters')
      .update({ equipped_items: items, updated_at: new Date().toISOString() })
      .eq('id', characterId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  getAllItems: async (): Promise<CharacterItem[]> => {
    const { data, error } = await supabase
      .from('character_items')
      .select('*')
      .order('unlock_level', { ascending: true })
    if (error) throw error
    return data
  },

  addExp: async (characterId: string, currentExp: number, currentLevel: number, addExp: number) => {
    const EXP_PER_LEVEL = 100
    let newExp = currentExp + addExp
    let newLevel = currentLevel
    while (newExp >= EXP_PER_LEVEL) {
      newExp -= EXP_PER_LEVEL
      newLevel++
    }
    const { data, error } = await supabase
      .from('characters')
      .update({ exp: newExp, level: newLevel })
      .eq('id', characterId)
      .select()
      .single()
    if (error) throw error
    return data
  },
}

// ============================================================
// EVENT MEDIA
// ============================================================
export const mediaApi = {
  getByEvent: async (eventId: string): Promise<EventMedia[]> => {
    const { data, error } = await supabase
      .from('event_media')
      .select('*')
      .eq('event_id', eventId)
      .order('sort_order', { ascending: true })
    if (error) throw error
    return data
  },

  add: async (media: Omit<EventMedia, 'id' | 'created_at'>): Promise<EventMedia> => {
    const { data, error } = await supabase
      .from('event_media')
      .insert(media)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // 유튜브 URL에서 메타 파싱
  parseYoutubeUrl: (url: string): { videoId: string | null; thumbnailUrl: string | null } => {
    const patterns = [
      /youtube\.com\/watch\?v=([^&]+)/,
      /youtu\.be\/([^?]+)/,
      /youtube\.com\/embed\/([^?]+)/,
    ]
    for (const pattern of patterns) {
      const match = url.match(pattern)
      if (match) {
        const videoId = match[1]
        return {
          videoId,
          thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
        }
      }
    }
    return { videoId: null, thumbnailUrl: null }
  },

  delete: async (mediaId: string) => {
    const { error } = await supabase.from('event_media').delete().eq('id', mediaId)
    if (error) throw error
  },

  // 사진 순서 저장: 배열 순서대로 sort_order = 0, 1, 2 ...
  // RLS UPDATE 정책(010 마이그레이션)이 없으면 에러 없이 0건 수정되므로 직접 확인
  updateOrder: async (mediaIds: string[]) => {
    const results = await Promise.all(
      mediaIds.map((id, idx) =>
        supabase.from('event_media').update({ sort_order: idx }).eq('id', id).select('id')
      )
    )
    const failed = results.find(r => r.error)
    if (failed?.error) throw failed.error
    if (results.some(r => (r.data ?? []).length === 0)) {
      throw new Error('사진 순서를 저장하지 못했어요. Supabase에 010_event_media_sort_order.sql을 실행했는지 확인해주세요.')
    }
  },

  uploadImage: async (eventId: string, userId: string, uri: string, sortOrder = 0): Promise<EventMedia> => {
    const uniqueId = `${Date.now()}_${Math.random().toString(36).slice(2)}`
    const mainName = `${eventId}/${uniqueId}.jpg`
    const thumbName = `${eventId}/${uniqueId}_thumb.jpg`

    const thumb = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 200 } }],
      { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG }
    )

    const [mainRes, thumbRes] = await Promise.all([
      fetch(uri),
      fetch(thumb.uri),
    ])
    const [mainBuf, thumbBuf] = await Promise.all([
      mainRes.arrayBuffer(),
      thumbRes.arrayBuffer(),
    ])

    const [mainUpload, thumbUpload] = await Promise.all([
      supabase.storage.from('event-images').upload(mainName, mainBuf, { contentType: 'image/jpeg', upsert: false }),
      supabase.storage.from('event-images').upload(thumbName, thumbBuf, { contentType: 'image/jpeg', upsert: false }),
    ])
    if (mainUpload.error) throw new Error(`이미지 업로드 실패: ${mainUpload.error.message}`)
    if (thumbUpload.error) throw new Error(`썸네일 업로드 실패: ${thumbUpload.error.message}`)

    const { data: { publicUrl } } = supabase.storage.from('event-images').getPublicUrl(mainName)
    const { data: { publicUrl: thumbUrl } } = supabase.storage.from('event-images').getPublicUrl(thumbName)

    const { data, error } = await supabase
      .from('event_media')
      .insert({ event_id: eventId, added_by: userId, media_type: 'image', url: publicUrl, thumbnail_url: thumbUrl, title: null, platform: null, sort_order: sortOrder })
      .select()
      .single()
    if (error) throw new Error(`미디어 저장 실패: ${error.message}`)
    return data
  },
}

// ============================================================
// MESSAGES (실시간 채팅)
// ============================================================
export const messageApi = {
  getRecent: async (coupleId: string, limit = 50): Promise<Message[]> => {
    const { data, error } = await supabase
      .from('messages')
      .select('*, sender:users(*)')
      .eq('couple_id', coupleId)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw error
    return (data ?? []).reverse()
  },

  // 특정 시각보다 이전 메시지를 페이지 단위로 불러옴 (스크롤을 위로 올렸을 때 과거 대화 추가 로딩)
  getOlderThan: async (coupleId: string, beforeCreatedAt: string, limit = 100): Promise<Message[]> => {
    const { data, error } = await supabase
      .from('messages')
      .select('*, sender:users(*)')
      .eq('couple_id', coupleId)
      .lt('created_at', beforeCreatedAt)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw error
    return (data ?? []).reverse()
  },

  send: async (coupleId: string, senderId: string, content: string): Promise<Message> => {
    const { data, error } = await supabase
      .from('messages')
      .insert({ couple_id: coupleId, sender_id: senderId, content })
      .select('*, sender:users(*)')
      .single()
    if (error) throw error
    return data
  },

  delete: async (messageId: string) => {
    const { error } = await supabase.from('messages').delete().eq('id', messageId)
    if (error) throw error
  },

  // 상대방이 보낸 읽지 않은 메시지를 모두 읽음 처리
  markAsRead: async (coupleId: string, myUserId: string) => {
    await supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .eq('couple_id', coupleId)
      .neq('sender_id', myUserId)
      .is('read_at', null)
  },

  subscribe: (
    coupleId: string,
    onInsert: (msg: Message) => void,
    onRead: (messageId: string, readAt: string) => void,
  ) => {
    return supabase
      .channel(`messages:${coupleId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `couple_id=eq.${coupleId}` },
        async (payload) => {
          const { data } = await supabase
            .from('messages')
            .select('*, sender:users(*)')
            .eq('id', payload.new.id)
            .single()
          if (data) onInsert(data)
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `couple_id=eq.${coupleId}` },
        (payload) => {
          if (payload.new.read_at) onRead(payload.new.id, payload.new.read_at)
        }
      )
      .subscribe()
  },
}
