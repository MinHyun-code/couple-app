import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ScrollView,
  Modal, Alert, ActivityIndicator,
} from 'react-native'
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { dateApi, calendarApi } from '../lib/api'
import { parseDay } from '../lib/calendarTab'
import { DATE_CATEGORIES, categoryLabel } from '../lib/dateIdeas'
import { sendPushNotification } from '../lib/notifications'
import { useAuthStore, useCoupleStore, useThemeStore } from '../store'
import type { DateIdea, DateCategory, CalendarEvent, InstagramLink } from '../types'
import { COLORS, FONTS, THEMES } from '../theme'
import QuickBar, { QUICK_BAR_SPACE } from '../components/QuickBar'
import IdeaSheet, { type IdeaForm } from '../components/IdeaSheet'
import ReelsSheet from '../components/ReelsSheet'
import ReelViewerScreen from './ReelViewerScreen'

const LINGER_MS = 3000 // 체크한 뒤 목록에서 빠지기까지 (그동안 되돌릴 수 있음)

const doneDate = (value: string | null) => {
  if (!value) return null
  const day = new Date(value)
  const now = new Date()
  if (day.toDateString() === now.toDateString()) return '오늘'
  return format(day, day.getFullYear() === now.getFullYear() ? 'M월 d일' : 'yyyy년 M월 d일')
}

export default function DateIdeasScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const user = useAuthStore(s => s.user)
  const couple = useCoupleStore(s => s.couple)
  const partner = useCoupleStore(s => s.partner)
  const { color: primary, soft, deep, bg } = THEMES[useThemeStore(s => s.themeKey)]

  const [ideas, setIdeas] = useState<DateIdea[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [category, setCategory] = useState<DateCategory | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [photos, setPhotos] = useState<Record<string, string>>({})

  const [compose, setCompose] = useState<{ idea: DateIdea | null } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [linkedEvents, setLinkedEvents] = useState<CalendarEvent[] | null>(null)
  const [reelsId, setReelsId] = useState<string | null>(null)
  const [viewer, setViewer] = useState<{ id: string; index: number } | null>(null)

  // 방금 체크해서 아직 목록에 남아 있는 항목 → 원래 상태 (되돌리기용)
  const [lingering, setLingering] = useState<Record<string, DateIdea['status']>>({})
  const [toast, setToast] = useState<{ id: string; count: number } | null>(null)
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const pending = useRef<Record<string, Promise<unknown>>>({})
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), [])

  const load = useCallback(async () => {
    if (!couple) return
    try {
      setIdeas(await dateApi.getAll(couple.id))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [couple?.id])
  useFocusEffect(useCallback(() => { load() }, [load]))

  useEffect(() => {
    if (showDone && couple) calendarApi.getIdeaPhotos(couple.id).then(setPhotos).catch(() => {})
  }, [showDone, couple?.id])

  const find = (id: string | null | undefined) => ideas?.find(i => i.id === id) ?? null
  const selected = find(selectedId)
  const reelsIdea = find(reelsId)
  const viewerIdea = find(viewer?.id)

  const all = ideas ?? []
  const done = useMemo(() => all
    .filter(i => i.status === 'completed')
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')), [ideas])
  const todo = useMemo(() => all
    .filter(i => (i.status !== 'completed' || lingering[i.id]) && (!category || i.category === category)), [ideas, lingering, category])
  const ratio = all.length > 0 ? done.length / all.length : 0

  const patch = (id: string, changes: Partial<DateIdea>) =>
    setIdeas(prev => prev?.map(i => (i.id === id ? { ...i, ...changes } : i)) ?? prev)

  // 상세 열릴 때 연결 일정 로드
  useEffect(() => {
    if (!selectedId) { setLinkedEvents(null); return }
    calendarApi.getByDateIdea(selectedId).then(setLinkedEvents).catch(() => setLinkedEvents([]))
  }, [selectedId])

  // 알림을 탭해서 특정 버킷리스트(또는 그 릴스)로 바로 이동해야 하는 경우
  const params = useLocalSearchParams<{ openId?: string; openReel?: string }>()
  useEffect(() => {
    if (!params.openId) return
    const openReel = params.openReel === '1'
    dateApi.getById(params.openId).then(idea => {
      if (!idea) return
      setIdeas(prev => (prev?.some(i => i.id === idea.id) ? prev.map(i => (i.id === idea.id ? idea : i)) : [idea, ...(prev ?? [])]))
      if (openReel) setViewer({ id: idea.id, index: 0 })
      else setSelectedId(idea.id)
    }).catch(() => {})
    router.setParams({ openId: undefined, openReel: undefined })
  }, [params.openId, params.openReel])

  // ── 완료 / 되돌리기 ──
  const stopLingering = (id: string) => {
    clearTimeout(timers.current[id])
    delete timers.current[id]
    setLingering(prev => { const { [id]: _, ...rest } = prev; return rest })
    setToast(prev => (prev?.id === id ? null : prev))
  }

  const complete = (idea: DateIdea) => {
    setLingering(prev => ({ ...prev, [idea.id]: idea.status }))
    patch(idea.id, { status: 'completed', completed_at: new Date().toISOString() })
    setToast({ id: idea.id, count: done.length + 1 })
    clearTimeout(timers.current[idea.id])
    timers.current[idea.id] = setTimeout(() => stopLingering(idea.id), LINGER_MS)
    pending.current[idea.id] = dateApi.complete(idea.id).catch((e: any) => {
      stopLingering(idea.id)
      patch(idea.id, { status: idea.status, completed_at: null })
      Alert.alert('완료하지 못했어요', e.message)
    })
  }

  const uncomplete = async (id: string) => {
    const idea = find(id)
    if (!idea) return
    const status = lingering[id] ?? 'wishlist'
    stopLingering(id)
    patch(id, { status, completed_at: null })
    try {
      await pending.current[id] // 완료 저장이 끝난 다음에 되돌려야 순서가 뒤바뀌지 않는다
      await dateApi.uncomplete(id, status)
    } catch (e: any) {
      patch(id, { status: 'completed', completed_at: idea.completed_at })
      Alert.alert('되돌리지 못했어요', e.message)
    }
  }

  // ── 등록 / 수정 / 삭제 ──
  const handleSave = async (form: IdeaForm): Promise<boolean> => {
    if (!couple || !user) return false
    const editing = compose?.idea
    try {
      if (editing) {
        await dateApi.update(editing.id, form)
        patch(editing.id, form)
      } else {
        const created = await dateApi.create({
          ...form, couple_id: couple.id, created_by: user.id, status: 'wishlist', completed_at: null,
        })
        setIdeas(prev => [created, ...(prev ?? [])])
        if (partner?.push_token) {
          sendPushNotification(partner.push_token, '새 버킷리스트가 등록됐어요 🧺', `"${created.title}"이(가) 추가됐어요`, { type: 'date_idea', id: created.id })
        }
      }
      setCompose(null)
      return true
    } catch (e: any) {
      Alert.alert('저장하지 못했어요', e.message)
      return false
    }
  }

  const handleDelete = (idea: DateIdea) => {
    Alert.alert('이 버킷리스트를 삭제할까요?', `"${idea.title}"`, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제', style: 'destructive',
        onPress: async () => {
          try {
            await dateApi.delete(idea.id)
            setSelectedId(null)
            setIdeas(prev => prev?.filter(i => i.id !== idea.id) ?? prev)
          } catch (e: any) {
            Alert.alert('삭제하지 못했어요', e.message)
          }
        },
      },
    ])
  }

  // ── 릴스 ── (화면에 먼저 반영하고, 저장에 실패하면 되돌린다)
  const saveLinks = async (id: string, change: (links: InstagramLink[]) => InstagramLink[]): Promise<boolean> => {
    const idea = find(id)
    if (!idea) return false
    const before = idea.instagram_links ?? []
    const after = change(before)
    patch(id, { instagram_links: after })
    try {
      await dateApi.update(id, { instagram_links: after })
      return true
    } catch (e: any) {
      patch(id, { instagram_links: before })
      Alert.alert('저장하지 못했어요', e.message)
      return false
    }
  }
  const addLink = async (id: string, url: string, memo: string | null) => {
    const ok = await saveLinks(id, links => [...links, { url, liked: false, memo }])
    if (ok && partner?.push_token) {
      sendPushNotification(partner.push_token, '새 릴스가 등록됐어요 🎬', `"${find(id)?.title}"에 같이 볼 영상이 추가됐어요`, { type: 'reel', id })
    }
  }
  const deleteLink = (id: string, url: string) => saveLinks(id, links => links.filter(l => l.url !== url))
  const toggleLike = (id: string, url: string) => saveLinks(id, links => links.map(l => (l.url === url ? { ...l, liked: !l.liked } : l)))

  const reelButton = (idea: DateIdea) => {
    const count = idea.instagram_links?.length ?? 0
    return count > 0 ? (
      <TouchableOpacity style={[styles.reel, { backgroundColor: soft }]} onPress={() => setViewer({ id: idea.id, index: 0 })} hitSlop={8} accessibilityLabel={`릴스 ${count}개 보기`}>
        <Ionicons name="play" size={13} color={deep} />
        <Text style={[styles.reelText, { color: deep }]}>{count}</Text>
      </TouchableOpacity>
    ) : (
      <TouchableOpacity style={[styles.reel, styles.reelEmpty]} onPress={() => setReelsId(idea.id)} hitSlop={8}>
        <Text style={[styles.reelText, { color: COLORS.body }]}>릴스 담기</Text>
      </TouchableOpacity>
    )
  }

  const check = (idea: DateIdea) => {
    const on = idea.status === 'completed'
    return (
      <TouchableOpacity
        onPress={() => (on ? uncomplete(idea.id) : complete(idea))}
        hitSlop={12}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={idea.title}
        style={[styles.check, on ? { backgroundColor: deep, borderColor: deep } : { borderColor: primary + '88' }]}
      >
        {on && <Ionicons name="checkmark" size={17} color="#fff" />}
      </TouchableOpacity>
    )
  }

  const row = (idea: DateIdea, sub: string | null, right: React.ReactNode) => (
    <TouchableOpacity style={styles.row} onPress={() => setSelectedId(idea.id)} activeOpacity={0.7}>
      {check(idea)}
      <View style={styles.flex1}>
        <Text style={styles.rowTitle} numberOfLines={1}>{idea.title}</Text>
        {!!sub && <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text>}
      </View>
      {right}
    </TouchableOpacity>
  )

  const listEmpty = (
    <View style={styles.empty}>
      {ideas === null && !failed ? <ActivityIndicator color={primary} /> : (
        <>
          <Text style={styles.emptyTitle}>
            {failed ? '목록을 불러오지 못했어요' : showDone ? '아직 완료한 일이 없어요' : category ? '이 종류는 아직 비어 있어요' : '아직 비어 있어요'}
          </Text>
          {failed ? (
            <TouchableOpacity onPress={load} hitSlop={8}><Text style={[styles.emptySub, { color: deep }]}>다시 불러오기</Text></TouchableOpacity>
          ) : (
            <Text style={styles.emptySub}>{showDone ? '동그라미를 누르면 여기에 모여요' : '같이 하고 싶은 일을 아래에 적어보세요'}</Text>
          )}
        </>
      )}
    </View>
  )

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: bg }]}>
      {showDone ? (
        <>
          <TouchableOpacity style={styles.backRow} onPress={() => setShowDone(false)} accessibilityLabel="뒤로">
            <Ionicons name="chevron-back" size={26} color={COLORS.ink} />
            <Text style={styles.backTitle}>함께한 일 {done.length}개</Text>
          </TouchableOpacity>
          <FlatList
            data={done}
            keyExtractor={i => i.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={listEmpty}
            renderItem={({ item }) => row(
              item,
              [doneDate(item.completed_at), item.location].filter(Boolean).join(', '),
              photos[item.id] ? <Image source={{ uri: photos[item.id] }} style={styles.photo} contentFit="cover" cachePolicy="memory-disk" /> : null,
            )}
          />
        </>
      ) : (
        <>
          {/* 진행률: 누르면 완료한 일 */}
          <TouchableOpacity style={styles.progress} onPress={() => setShowDone(true)} activeOpacity={0.7} accessibilityHint="완료한 일을 볼 수 있어요">
            <View style={styles.progressTop}>
              <Text style={styles.progressText}>
                {all.length === 0 ? '우리의 버킷리스트' : <>{all.length}개 중 <Text style={{ fontFamily: FONTS.extra, color: deep }}>{done.length}개</Text>를 함께 했어요</>}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.sub} />
            </View>
            <View style={[styles.track, { backgroundColor: soft }]}>
              <View style={[styles.fill, { backgroundColor: primary, width: `${ratio * 100}%` }]} />
            </View>
          </TouchableOpacity>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent}>
            {[{ key: null, label: '전체' }, ...DATE_CATEGORIES].map(c => (
              <TouchableOpacity key={c.label} style={[styles.chip, category === c.key && styles.chipOn]} onPress={() => setCategory(c.key)}>
                <Text style={[styles.chipText, category === c.key && styles.chipTextOn]}>{c.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Animated.FlatList
            data={todo}
            keyExtractor={i => i.id}
            contentContainerStyle={[styles.list, { paddingBottom: QUICK_BAR_SPACE + 60 }]}
            itemLayoutAnimation={LinearTransition.duration(220)}
            ListEmptyComponent={listEmpty}
            renderItem={({ item }) => row(item, item.location, reelButton(item))}
          />

          {toast && (
            <Animated.View key={toast.id} entering={FadeInDown.duration(180)} exiting={FadeOut.duration(150)} style={styles.toast}>
              <Text style={styles.toastText} numberOfLines={1}>완료했어요! 함께한 일 {toast.count}개째예요</Text>
              <TouchableOpacity onPress={() => uncomplete(toast.id)} hitSlop={12}>
                <Text style={[styles.toastUndo, { color: soft }]}>되돌리기</Text>
              </TouchableOpacity>
            </Animated.View>
          )}
          <QuickBar placeholder="같이 하고 싶은 일을 적어보세요" color={primary} onPress={() => setCompose({ idea: null })} />
        </>
      )}

      {/* ── 상세 ── */}
      <Modal visible={!!selected} animationType="slide" statusBarTranslucent onRequestClose={() => setSelectedId(null)}>
        {selected && (
          <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
            <View style={styles.detailHeader}>
              <TouchableOpacity onPress={() => setSelectedId(null)} hitSlop={10} accessibilityLabel="닫기">
                <Ionicons name="close" size={26} color={COLORS.ink} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { const idea = selected; setSelectedId(null); setTimeout(() => setCompose({ idea }), 350) }} hitSlop={10}>
                <Text style={[styles.detailEdit, { color: deep }]}>수정</Text>
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={[styles.detail, { paddingBottom: insets.bottom + 32 }]}>
              <Text style={[styles.detailCat, { color: deep }]}>{categoryLabel(selected.category)}</Text>
              <Text style={styles.detailTitle}>{selected.title}</Text>
              {!!selected.location && (
                <View style={styles.detailPlace}>
                  <Ionicons name="location" size={16} color={COLORS.sub} />
                  <Text style={styles.detailPlaceText}>{selected.location}</Text>
                </View>
              )}
              {!!selected.description && <Text style={styles.detailMemo}>{selected.description}</Text>}

              <TouchableOpacity
                style={[styles.detailBtn, { backgroundColor: selected.status === 'completed' ? soft : deep }]}
                onPress={() => {
                  if (selected.status === 'completed') uncomplete(selected.id)
                  else { complete(selected); setSelectedId(null) }
                }}
              >
                <Ionicons name="checkmark" size={19} color={selected.status === 'completed' ? deep : '#fff'} />
                <Text style={[styles.detailBtnText, { color: selected.status === 'completed' ? deep : '#fff' }]}>
                  {selected.status === 'completed' ? '함께한 일이에요. 눌러서 되돌리기' : '함께 했어요'}
                </Text>
              </TouchableOpacity>

              <Text style={styles.detailLabel}>연결된 일정</Text>
              {linkedEvents === null ? <ActivityIndicator color={primary} style={styles.detailLoading} />
                : linkedEvents.length === 0 ? <Text style={styles.detailEmpty}>연결된 일정이 없어요</Text>
                : linkedEvents.map(ev => (
                  <TouchableOpacity key={ev.id} style={styles.linked} onPress={() => { setSelectedId(null); router.push(`/event/${ev.id}` as any) }}>
                    <View style={styles.flex1}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{ev.title}</Text>
                      <Text style={styles.rowSub}>{format(parseDay(ev.event_date), 'yyyy년 M월 d일 (E)', { locale: ko })}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={COLORS.faint} />
                  </TouchableOpacity>
                ))}

              <TouchableOpacity style={styles.delete} onPress={() => handleDelete(selected)} hitSlop={8}>
                <Text style={styles.deleteText}>삭제</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}
      </Modal>

      <IdeaSheet visible={!!compose} idea={compose?.idea ?? null} onClose={() => setCompose(null)} onSave={handleSave} />

      <ReelsSheet
        visible={!!reelsIdea}
        links={reelsIdea?.instagram_links ?? []}
        onClose={() => setReelsId(null)}
        onAdd={(url, memo) => { if (reelsId) addLink(reelsId, url, memo) }}
        onDelete={url => { if (reelsId) deleteLink(reelsId, url) }}
        onOpen={index => {
          const id = reelsId
          setReelsId(null)
          if (id) setTimeout(() => setViewer({ id, index }), 350) // 창이 닫힌 뒤에 연다
        }}
      />

      {/* 릴스로 보기 */}
      <Modal visible={!!viewerIdea} animationType="slide" statusBarTranslucent transparent onRequestClose={() => setViewer(null)}>
        {viewerIdea && viewer && (
          <ReelViewerScreen
            title={viewerIdea.title}
            links={viewerIdea.instagram_links ?? []}
            initialIndex={viewer.index}
            onClose={() => setViewer(null)}
            onToggleLike={url => toggleLike(viewer.id, url)}
            onAddLink={(url, memo) => addLink(viewer.id, url, memo)}
            onDeleteLink={url => deleteLink(viewer.id, url)}
          />
        )}
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex1: { flex: 1 },

  progress: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12 },
  progressTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  progressText: { fontFamily: FONTS.semi, fontSize: 19, color: COLORS.ink },
  track: { height: 8, borderRadius: 4, marginTop: 12, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },

  chips: { flexGrow: 0 },
  chipsContent: { paddingHorizontal: 20, paddingVertical: 4, gap: 8 },
  chip: { height: 34, justifyContent: 'center', borderRadius: 17, borderWidth: 1, borderColor: '#E6D8DE', paddingHorizontal: 14 },
  chipOn: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  chipText: { fontFamily: FONTS.semi, fontSize: 14, color: COLORS.body },
  chipTextOn: { color: '#fff' },

  list: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24, flexGrow: 1 },
  row: { minHeight: 73, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  check: { width: 27, height: 27, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: FONTS.semi, fontSize: 17, color: COLORS.ink },
  rowSub: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.sub, marginTop: 2 },
  reel: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 29, borderRadius: 15, paddingHorizontal: 10 },
  reelEmpty: { borderWidth: 1, borderColor: '#E6D8DE' },
  reelText: { fontFamily: FONTS.bold, fontSize: 13 },
  photo: { width: 52, height: 52, borderRadius: 13, backgroundColor: COLORS.field },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: 60 },
  emptyTitle: { fontFamily: FONTS.bold, fontSize: 19, color: COLORS.ink },
  emptySub: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub },

  toast: {
    position: 'absolute', left: 16, right: 16, bottom: 78, height: 50, borderRadius: 15, paddingHorizontal: 18,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: COLORS.ink,
  },
  toastText: { flex: 1, fontFamily: FONTS.semi, fontSize: 15, color: '#fff' },
  toastUndo: { fontFamily: FONTS.bold, fontSize: 15 },

  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 56, paddingHorizontal: 14 },
  backTitle: { fontFamily: FONTS.bold, fontSize: 20, color: COLORS.ink },

  detailHeader: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 },
  detailEdit: { fontFamily: FONTS.bold, fontSize: 16 },
  detail: { paddingHorizontal: 22, paddingTop: 12 },
  detailCat: { fontFamily: FONTS.bold, fontSize: 14 },
  detailTitle: { fontFamily: FONTS.bold, fontSize: 25, lineHeight: 33, color: COLORS.ink, marginTop: 4 },
  detailPlace: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  detailPlaceText: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub },
  detailMemo: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 25, color: COLORS.body, marginTop: 14 },
  detailBtn: { height: 52, borderRadius: 15, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  detailBtnText: { fontFamily: FONTS.bold, fontSize: 16 },
  detailLabel: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.ink, marginTop: 30 },
  detailLoading: { marginTop: 14, alignSelf: 'flex-start' },
  detailEmpty: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub, marginTop: 8 },
  linked: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  delete: { alignSelf: 'flex-start', marginTop: 30 },
  deleteText: { fontFamily: FONTS.semi, fontSize: 15, color: COLORS.danger },
})
