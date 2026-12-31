import React, { useState, useEffect, useCallback } from 'react'
import {
  View, Text, TouchableOpacity, StyleSheet, TextInput,
  Alert, ActivityIndicator, ScrollView,
  Platform, Dimensions, Keyboard
} from 'react-native'
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated'
import { Image } from 'expo-image'
import EventDetail, { PhotoViewer, CONTENT_PAD, DATE_CAT_EMOJI } from '../../src/components/EventDetail'
import EventDetailSkeleton from '../../src/components/EventDetailSkeleton'
import SortablePhotoGrid, { type SortablePhoto } from '../../src/components/SortablePhotoGrid'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import * as ImageManipulator from 'expo-image-manipulator'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import { format } from 'date-fns'
import { calendarApi, mediaApi, dateApi } from '../../src/lib/api'
import { eventDateLabel, lastDay } from '../../src/lib/eventDates'
import { sendPushNotification } from '../../src/lib/notifications'
import { useAuthStore, useCoupleStore, useThemeStore } from '../../src/store'
import { FONT_HEADING, THEMES } from '../../src/theme'
import type { CalendarEvent, EventCategory, EventMedia, DateIdea } from '../../src/types'
import { getRegionByCode } from '../../src/data/regions'
import { DatePickerModal, IdeaPickerModal, RegionPickerModal } from '../../src/components/EventPickers'

const { width: SCREEN_W } = Dimensions.get('window')

export default function EventDetailScreen() {
  // edit=1: 날짜별 일정 화면에서 바로 수정으로 들어온 경우 (저장하면 그 화면으로 돌아감)
  // owner=me: 내 캘린더에서 등록하는 개인 일정
  const { id, date, category, edit, owner } = useLocalSearchParams<{ id: string; date?: string; category?: string; edit?: string; owner?: string }>()
  const router = useRouter()
  const user = useAuthStore(s => s.user)
  const couple = useCoupleStore(s => s.couple)
  const partner = useCoupleStore(s => s.partner)
  const primary = THEMES[useThemeStore(s => s.themeKey)].color
  const isNew = id === 'new'
  const isPersonal = isNew && owner === 'me'
  const openedForEdit = edit === '1'

  const insets = useSafeAreaInsets()
  const headerTop = insets.top + 8 // 날짜별 일정 화면과 같은 높이
  const [event, setEvent] = useState<CalendarEvent | null>(null)
  const [loading, setLoading] = useState(!isNew)
  const [editing, setEditing] = useState(isNew || openedForEdit)
  const [saving, setSaving] = useState(false)
  const [newMediaUrls, setNewMediaUrls] = useState<Set<string>>(new Set())
  const [viewingImageIdx, setViewingImageIdx] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const [form, setForm] = useState({ title: '', description: '', category: (category as EventCategory | undefined) ?? 'date', isRecurring: false, icon: '' })
  const [linkedIdea, setLinkedIdea] = useState<DateIdea | null>(null)
  const [ideaPickerVisible, setIdeaPickerVisible] = useState(false)
  const [allIdeas, setAllIdeas] = useState<DateIdea[]>([])
  const [eventDate, setEventDate] = useState(date ?? format(new Date(), 'yyyy-MM-dd'))
  const [endDate, setEndDate] = useState(eventDate)
  const [datePickerVisible, setDatePickerVisible] = useState(false)
  const [newPhotos, setNewPhotos] = useState<string[]>([])
  const [regionCode, setRegionCode] = useState<string | null>(null)
  const [regionPickerVisible, setRegionPickerVisible] = useState(false)
  const loadEvent = useCallback(async () => {
    if (!id || isNew) return
    setLoading(true)
    try {
      const data = await calendarApi.getById(id)
      setEvent(data)
      setForm({ title: data.title, description: data.description ?? '', category: data.category, isRecurring: data.is_recurring ?? false, icon: data.icon ?? '' })
      setEventDate(data.event_date)
      setEndDate(lastDay(data))
      setRegionCode(data.region_code ?? null)
      const imageUrls = (data.media ?? []).filter(m => m.media_type === 'image').map(m => m.url)
      if (imageUrls.length > 0) Image.prefetch(imageUrls)
    } catch (e: any) {
      Alert.alert('오류', e.message)
    } finally {
      setLoading(false)
    }
  }, [id, isNew])

  useEffect(() => { loadEvent() }, [loadEvent])

  useEffect(() => {
    if ((isNew || editing) && couple) {
      dateApi.getAll(couple.id).then(setAllIdeas).catch(() => {})
    }
  }, [isNew, editing, couple])

  useEffect(() => {
    if (editing && !isNew) {
      setLinkedIdea((event?.date_idea as DateIdea | undefined) ?? null)
    } else if (!editing && !isNew) {
      setLinkedIdea(null)
    }
    // event?.id: 수정 화면으로 바로 들어오면 일정을 불러온 뒤에 연결된 버킷리스트를 채워야 함
  }, [editing, event?.id])

  // 편집 중 바꾼 사진 순서 (사진 id 배열, 저장 버튼 누를 때 DB 반영). null이면 바꾸지 않음
  const [mediaOrder, setMediaOrder] = useState<string[] | null>(null)
  const [draggingPhoto, setDraggingPhoto] = useState(false)
  useEffect(() => { setMediaOrder(null) }, [editing])
  const orderImages = (list: EventMedia[]) => {
    if (!mediaOrder) return list
    const rank = (m: EventMedia) => { const i = mediaOrder.indexOf(m.id); return i === -1 ? Infinity : i }
    return [...list].sort((a, b) => rank(a) - rank(b))
  }

  // 키보드가 올라와 있을 때만 툴바에 "키보드 내리기" 버튼 표시
  const [keyboardVisible, setKeyboardVisible] = useState(false)
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const showSub = Keyboard.addListener(showEvt, () => setKeyboardVisible(true))
    const hideSub = Keyboard.addListener(hideEvt, () => setKeyboardVisible(false))
    return () => { showSub.remove(); hideSub.remove() }
  }, [])

  // 편집 화면 아래 여백 = 키보드 높이 (키보드 없을 땐 홈 인디케이터 영역만큼)
  // iOS만 적용 — Android는 기존처럼 시스템이 화면 크기를 줄임
  const keyboard = useAnimatedKeyboard()
  const safeBottom = insets.bottom
  const keyboardPadStyle = useAnimatedStyle(() => ({
    paddingBottom: Platform.OS === 'ios' ? Math.max(keyboard.height.value, safeBottom) : safeBottom,
  }))

  // 여러 날 일정은 개인 캘린더에서만. 우리 일정과 기념일은 하루짜리
  const singleDay = !(isPersonal || event?.owner_id) || form.category === 'anniversary' || form.isRecurring
  const end_date = !singleDay && endDate > eventDate ? endDate : null

  const handleSave = async () => {
    if (!form.title.trim()) return
    setSaving(true)
    try {
      if (isNew) {
        if (!couple || !user) return
        const created = await calendarApi.create({
          couple_id: couple.id,
          created_by: user.id,
          title: form.title,
          description: form.description || null,
          event_date: eventDate,
          ...(end_date ? { end_date } : {}),
          category: form.category,
          is_completed: false,
          is_recurring: form.isRecurring,
          icon: form.icon || null,
          date_idea_id: form.category === 'anniversary' ? null : (linkedIdea?.id ?? null),
          region_code: regionCode,
          ...(isPersonal ? { owner_id: user.id } : {}),
        })
        if (newPhotos.length > 0) {
          setUploading(true)
          try {
            // 편집 화면에서 정한 순서대로 sort_order 저장
            await Promise.all(newPhotos.map((uri, idx) => mediaApi.uploadImage(created.id, user.id, uri, idx)))
          } finally {
            setUploading(false)
          }
        }
        // 개인 일정은 상대에게 알리지 않는다
        if (partner?.push_token && !isPersonal) {
          sendPushNotification(partner.push_token, '새 일정이 등록됐어요 💕', `"${form.title}" 일정이 추가됐어요`, { type: 'event', id: created.id })
        }
        router.back()
      } else {
        if (!event) return
        await calendarApi.update(event.id, {
          title: form.title,
          description: form.description,
          event_date: eventDate,
          ...(end_date || event.end_date ? { end_date } : {}),
          category: form.category,
          is_recurring: form.isRecurring,
          icon: form.icon || null,
          date_idea_id: form.category === 'anniversary' ? null : (linkedIdea?.id ?? null),
          region_code: regionCode,
        })
        // 사진 순서를 바꿨으면 저장 (지금 남아있는 사진만)
        if (mediaOrder) {
          const ordered = orderImages((event.media ?? []).filter(m => m.media_type === 'image'))
          await mediaApi.updateOrder(ordered.map(m => m.id))
        }
        if (openedForEdit) {
          router.back()
          return
        }
        await loadEvent()
        setEditing(false)
      }
    } catch (e: any) {
      Alert.alert('오류', e.message)
    } finally {
      setSaving(false)
    }
  }

  const handleAddImage = async () => {
    if (!event || !user) return
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('권한 필요', '사진 접근 권한이 필요해요.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.8,
    })
    if (result.canceled || result.assets.length === 0) return
    setUploading(true)
    try {
      const uploaded = await Promise.all(
        result.assets.map(async asset => {
          const compressed = await ImageManipulator.manipulateAsync(
            asset.uri,
            [{ resize: { width: 1200 } }],
            { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
          )
          return compressed.uri
        })
      ).then(uris => {
        // 새 사진은 기존 사진 뒤에 붙임
        const base = (event.media ?? []).filter(m => m.media_type === 'image').length
        return Promise.all(uris.map((uri, i) => mediaApi.uploadImage(event.id, user.id, uri, base + i)))
      })
      setEvent(prev => prev ? { ...prev, media: [...(prev.media ?? []), ...uploaded] } : prev)
      setNewMediaUrls(new Set(uploaded.map(m => m.url)))
    } catch (e: any) {
      Alert.alert('업로드 오류', e.message)
      setUploading(false)
    }
  }

  const handlePickNewPhotos = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('권한 필요', '사진 접근 권한이 필요해요.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.8,
    })
    if (result.canceled || result.assets.length === 0) return
    setUploading(true)
    try {
      const compressed = await Promise.all(
        result.assets.map(async asset => {
          const c = await ImageManipulator.manipulateAsync(
            asset.uri,
            [{ resize: { width: 1200 } }],
            { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
          )
          return c.uri
        })
      )
      setNewPhotos(prev => [...prev, ...compressed])
    } catch (e: any) {
      Alert.alert('오류', e.message)
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteMedia = (media: EventMedia) => {
    Alert.alert('사진 삭제', '이 사진을 삭제할까요?', [
      { text: '취소' },
      {
        text: '삭제', style: 'destructive', onPress: async () => {
          await mediaApi.delete(media.id)
          await loadEvent()
        }
      }
    ])
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={[styles.editHeader, { paddingTop: headerTop }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.editBackBtn} hitSlop={8}>
            <Ionicons name="chevron-back" size={28} color="#222" />
          </TouchableOpacity>
        </View>
        <EventDetailSkeleton />
      </View>
    )
  }

  if (!isNew && !event) return null

  const images = isNew ? [] : (event?.media ?? []).filter(m => m.media_type === 'image')

  const titleValid = form.title.trim().length > 0
  const isAnniversary = form.category === 'anniversary'

  // 방금 업로드한 사진이 화면에 다 뜨면 업로드 표시를 끔
  const markMediaReady = (url: string) => {
    if (!newMediaUrls.has(url)) return
    setNewMediaUrls(prev => {
      const next = new Set(prev)
      next.delete(url)
      if (next.size === 0) setUploading(false)
      return next
    })
  }

  // 편집/등록 모드 사진: 4열 그리드, 길게 눌러 끌면 순서 변경 (첫 칸은 사진 추가 + 개수, 첫 사진은 "대표")
  const editPhotos: SortablePhoto[] = isNew
    ? newPhotos.map(uri => ({
        key: uri,
        uri,
        onRemove: () => setNewPhotos(prev => prev.filter(u => u !== uri)),
      }))
    : orderImages(images).map(m => ({
        key: m.id,
        uri: m.url,
        onPress: () => { const idx = images.indexOf(m); setViewingImageIdx(idx) },
        onRemove: () => handleDeleteMedia(m),
        onReady: () => markMediaReady(m.url),
      }))

  const editPhotoGrid = (
    <SortablePhotoGrid
      width={SCREEN_W - CONTENT_PAD * 2}
      photos={editPhotos}
      primary={primary}
      addDisabled={uploading}
      onAdd={isNew ? handlePickNewPhotos : handleAddImage}
      onReorder={keys => (isNew ? setNewPhotos(keys) : setMediaOrder(keys))}
      onDragStateChange={setDraggingPhoto}
    />
  )


  return (
    <View style={styles.container}>
      {editing ? (
        <>
          {/* ── 편집/등록 헤더: 뒤로 + 날짜(눌러서 변경) + 저장 ── */}
          <View style={[styles.editHeader, { paddingTop: headerTop }]}>
            <View style={styles.editHeaderSide}>
              <TouchableOpacity onPress={() => router.back()} style={styles.editBackBtn} hitSlop={8}>
                <Ionicons name="chevron-back" size={28} color="#222" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.editDateBtn} onPress={() => setDatePickerVisible(true)} hitSlop={8} activeOpacity={0.6} accessibilityLabel="날짜 변경">
              <Text style={styles.viewHeaderDate} numberOfLines={1}>{eventDateLabel({ event_date: eventDate, end_date })}</Text>
              <Ionicons name="chevron-down" size={16} color="#999" />
            </TouchableOpacity>
            <View style={[styles.editHeaderSide, styles.editHeaderRight]}>
              <TouchableOpacity onPress={handleSave} disabled={saving || !titleValid} hitSlop={8}>
                <Text style={[styles.editSaveText, { color: titleValid && !saving ? primary : '#D5D5D5' }]}>
                  {saving ? '저장중' : '저장'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 키보드 높이를 UI 스레드에서 프레임 단위로 따라감 → 툴바가 키보드와 동시에 올라옴 */}
          <Animated.View style={[styles.flex1, keyboardPadStyle]}>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.editContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              scrollEnabled={!draggingPhoto}
            >
              {/* 제목 / 메모 - 테두리 없는 입력 */}
              <TextInput
                style={styles.editTitleInput}
                value={form.title}
                onChangeText={t => setForm(f => ({ ...f, title: t }))}
                placeholder="제목을 입력해주세요"
                placeholderTextColor="#C4C4C4"
              />
              <View style={styles.editDivider} />
              <TextInput
                style={styles.editMemoInput}
                value={form.description}
                onChangeText={t => setForm(f => ({ ...f, description: t }))}
                placeholder="메모를 입력해주세요"
                placeholderTextColor="#C4C4C4"
                multiline
                scrollEnabled={false}
                textAlignVertical="top"
              />

              {/* 사진 썸네일 */}
              {editPhotoGrid}

              {/* 연결된 버킷리스트 / 지역 태그 */}
              {((linkedIdea && !isAnniversary) || regionCode) && (
                <View style={styles.tagRow}>
                  {linkedIdea && !isAnniversary && (
                    <View style={[styles.tag, { backgroundColor: primary + '14' }]}>
                      <Text style={[styles.tagText, { color: primary }]} numberOfLines={1}>
                        {DATE_CAT_EMOJI[linkedIdea.category]} {linkedIdea.title}
                      </Text>
                      <TouchableOpacity onPress={() => setLinkedIdea(null)} hitSlop={8}>
                        <Ionicons name="close" size={14} color={primary} />
                      </TouchableOpacity>
                    </View>
                  )}
                  {regionCode && (
                    <View style={[styles.tag, { backgroundColor: primary + '14' }]}>
                      <Text style={[styles.tagText, { color: primary }]} numberOfLines={1}>
                        📍 {getRegionByCode(regionCode)?.fullName}
                      </Text>
                      <TouchableOpacity onPress={() => setRegionCode(null)} hitSlop={8}>
                        <Ionicons name="close" size={14} color={primary} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>

            {/* ── 하단 툴바 (키보드 바로 위) ── */}
            <View style={styles.toolbar}>
              {!isAnniversary && !isPersonal && !event?.owner_id && (
                <TouchableOpacity style={styles.toolBtn} onPress={() => setIdeaPickerVisible(true)}>
                  <Ionicons name={linkedIdea ? 'heart' : 'heart-outline'} size={20} color={linkedIdea ? primary : '#888'} />
                  <Text style={[styles.toolText, linkedIdea && { color: primary }]}>버킷리스트</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.toolBtn} onPress={() => setRegionPickerVisible(true)}>
                <Ionicons name={regionCode ? 'location' : 'location-outline'} size={20} color={regionCode ? primary : '#888'} />
                <Text style={[styles.toolText, !!regionCode && { color: primary }]}>지역</Text>
              </TouchableOpacity>
              {/* 기념일만: 매년 반복 (누르면 켜지고 테마 색으로 표시) */}
              {isAnniversary && (
                <TouchableOpacity
                  style={styles.toolBtn}
                  onPress={() => setForm(f => ({ ...f, isRecurring: !f.isRecurring }))}
                  activeOpacity={0.7}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: form.isRecurring }}
                  accessibilityLabel="매년 반복"
                >
                  <Text style={[styles.toolText, form.isRecurring && { color: primary }]}>매년 반복</Text>
                </TouchableOpacity>
              )}
              <View style={styles.flex1} />
              {keyboardVisible && (
                <TouchableOpacity onPress={Keyboard.dismiss} hitSlop={10}>
                  <MaterialCommunityIcons name="keyboard-close" size={26} color="#999" />
                </TouchableOpacity>
              )}
            </View>
          </Animated.View>
        </>
      ) : (
        <>
          {/* ── 조회 헤더 ── */}
          <View style={[styles.editHeader, { paddingTop: headerTop }]}>
            <TouchableOpacity onPress={() => router.back()} style={styles.editBackBtn} hitSlop={8}>
              <Ionicons name="chevron-back" size={28} color="#222" />
            </TouchableOpacity>
            <Text style={styles.viewHeaderDate}>{eventDateLabel(event!)}</Text>
            <View style={styles.viewHeaderSpacer} />
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.editContent}
          >
            <EventDetail
              event={event!}
              readOnly={!!event!.owner_id && event!.owner_id !== user?.id}
              onEdit={() => setEditing(true)}
              onDeleted={() => router.back()}
            />
          </ScrollView>
        </>
      )}

      <IdeaPickerModal
        visible={ideaPickerVisible}
        ideas={allIdeas}
        onClose={() => setIdeaPickerVisible(false)}
        onSelect={idea => {
          setLinkedIdea(idea)
          setIdeaPickerVisible(false)
        }}
      />

      <DatePickerModal
        visible={datePickerVisible}
        value={eventDate}
        end={end_date ?? eventDate}
        primary={primary}
        onClose={() => setDatePickerVisible(false)}
        {...(singleDay
          ? { onSelect: (d: string) => { setEventDate(d); setEndDate(d); setDatePickerVisible(false) } }
          : { onSelectRange: (start: string, end: string) => { setEventDate(start); setEndDate(end); setDatePickerVisible(false) } })}
      />

      <RegionPickerModal
        visible={regionPickerVisible}
        value={regionCode}
        primary={primary}
        onClose={() => setRegionPickerVisible(false)}
        onSelect={code => { setRegionCode(code); setRegionPickerVisible(false) }}
      />

      <PhotoViewer images={images} index={viewingImageIdx} onClose={() => setViewingImageIdx(null)} />

      {uploading && (
        <View style={styles.uploadOverlay}>
          <View style={styles.uploadBox}>
            <ActivityIndicator color={primary} size="large" />
            <Text style={styles.uploadText}>사진 처리 중...</Text>
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  uploadOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  uploadBox: { backgroundColor: '#fff', borderRadius: 16, paddingVertical: 28, paddingHorizontal: 40, alignItems: 'center', gap: 14 },
  uploadText: { fontFamily: FONT_HEADING, fontSize: 15, color: '#333' },
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: { flex: 1 },
  flex1: { flex: 1 },

  // ── 편집/등록 모드 (글쓰기 화면 스타일) ──
  editHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingBottom: 8, backgroundColor: '#fff',
  },
  editBackBtn: { padding: 2 },
  // 양쪽 폭을 같게 해서 날짜가 가운데 오게
  editHeaderSide: { width: 60, alignItems: 'flex-start' },
  editHeaderRight: { alignItems: 'flex-end' },
  editDateBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  viewHeaderDate: { fontFamily: FONT_HEADING, fontSize: 17, color: '#222' },
  viewHeaderSpacer: { width: 32 },
  editSaveText: { fontFamily: FONT_HEADING, fontSize: 17, fontWeight: '700', paddingHorizontal: 6 },
  editContent: { paddingHorizontal: CONTENT_PAD, paddingTop: 8, paddingBottom: 32, gap: 16 },
  editTitleInput: {
    fontFamily: FONT_HEADING, fontSize: 19, color: '#222',
    paddingVertical: 6, paddingHorizontal: 0, marginTop: 4,
  },
  editDivider: { height: 1, backgroundColor: '#F0F0F0', marginTop: -6 },
  editMemoInput: {
    fontFamily: FONT_HEADING, fontSize: 14, color: '#333', lineHeight: 22,
    minHeight: 160, paddingTop: 0, paddingHorizontal: 0,
  },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, maxWidth: '100%' },
  tagText: { fontFamily: FONT_HEADING, fontSize: 14, flexShrink: 1 },
  toolbar: {
    flexDirection: 'row', alignItems: 'center', gap: 18,
    paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10,
    borderTopWidth: 1, borderColor: '#F0F0F0', backgroundColor: '#fff',
  },
  toolBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  toolText: { fontFamily: FONT_HEADING, fontSize: 15, color: '#666' },
})
