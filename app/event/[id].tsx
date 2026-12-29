import React, { useState, useEffect, useCallback } from 'react'
import {
  View, Text, TouchableOpacity, Pressable, StyleSheet, TextInput,
  Alert, ActivityIndicator, ScrollView, FlatList,
  Platform, StatusBar, Dimensions, Modal, Keyboard
} from 'react-native'
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated'
import { Image } from 'expo-image'
import EventDetail, { PhotoViewer, ANNIVERSARY_EMOJI, CONTENT_PAD, DATE_CAT_EMOJI } from '../../src/components/EventDetail'
import EventDetailSkeleton from '../../src/components/EventDetailSkeleton'
import SortablePhotoGrid, { type SortablePhoto } from '../../src/components/SortablePhotoGrid'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import * as ImageManipulator from 'expo-image-manipulator'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { calendarApi, mediaApi, dateApi } from '../../src/lib/api'
import { sendPushNotification } from '../../src/lib/notifications'
import { useAuthStore, useCoupleStore, useThemeStore, useFavoriteRegionsStore } from '../../src/store'
import { FONT_HEADING, THEMES } from '../../src/theme'
import type { CalendarEvent, EventCategory, EventMedia, DateIdea } from '../../src/types'
import { PROVINCES, getRegionsByProvince, getRegionByCode, REGIONS } from '../../src/data/regions'
import type { Region } from '../../src/data/regions'

const { width: SCREEN_W } = Dimensions.get('window')
const ANNIVERSARY_ICONS = ['🎂', '💑', '💍', '🌹', '🎉', '❤️', '🥂', '🎁', '💝', '🫶', '🌸', '🎊', '✨', '🥰', '💕', '🌺', '🍾', '🕯️']

const TOP_PAD = Platform.OS === 'ios' ? 56 : (StatusBar.currentHeight ?? 0) + 12

const WEEKDAYS_SHORT = ['일', '월', '화', '수', '목', '금', '토']

function buildMonthDays(year: number, month: number) {
  const first = new Date(year, month - 1, 1).getDay()
  const total = new Date(year, month, 0).getDate()
  const days: { day: number; dateStr: string; empty: boolean }[] = []
  for (let i = 0; i < first; i++) days.push({ day: 0, dateStr: '', empty: true })
  for (let d = 1; d <= total; d++) {
    const mm = String(month).padStart(2, '0')
    const dd = String(d).padStart(2, '0')
    days.push({ day: d, dateStr: `${year}-${mm}-${dd}`, empty: false })
  }
  while (days.length % 7 !== 0) days.push({ day: 0, dateStr: '', empty: true })
  return days
}

function DatePickerModal({ visible, value, primary, onClose, onSelect }: {
  visible: boolean; value: string; primary: string; onClose: () => void; onSelect: (d: string) => void
}) {
  const [year, setYear] = useState(() => parseInt(value.slice(0, 4)))
  const [month, setMonth] = useState(() => parseInt(value.slice(5, 7)))
  useEffect(() => {
    if (visible) {
      setYear(parseInt(value.slice(0, 4)))
      setMonth(parseInt(value.slice(5, 7)))
    }
  }, [visible, value])

  const days = buildMonthDays(year, month)
  const numWeeks = Math.ceil(days.length / 7)

  const prevMonth = () => {
    if (month === 1) { setYear(y => y - 1); setMonth(12) }
    else setMonth(m => m - 1)
  }
  const nextMonth = () => {
    if (month === 12) { setYear(y => y + 1); setMonth(1) }
    else setMonth(m => m + 1)
  }

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={dpStyles.overlay} onPress={onClose}>
        <Pressable style={dpStyles.sheet} onPress={e => e.stopPropagation()}>
          <View style={dpStyles.header}>
            <TouchableOpacity style={dpStyles.navBtn} onPress={prevMonth}>
              <Text style={[dpStyles.navArrow, { color: primary }]}>‹</Text>
            </TouchableOpacity>
            <Text style={dpStyles.monthLabel}>{year}년 {month}월</Text>
            <TouchableOpacity style={dpStyles.navBtn} onPress={nextMonth}>
              <Text style={[dpStyles.navArrow, { color: primary }]}>›</Text>
            </TouchableOpacity>
          </View>
          <View style={dpStyles.weekRow}>
            {WEEKDAYS_SHORT.map((d, i) => (
              <Text key={d} style={[dpStyles.weekday, i === 0 && { color: '#FF6B6B' }, i === 6 && { color: '#74B9FF' }]}>{d}</Text>
            ))}
          </View>
          {Array.from({ length: numWeeks }, (_, wi) => (
            <View key={wi} style={dpStyles.weekRow}>
              {days.slice(wi * 7, wi * 7 + 7).map((day, di) => (
                <TouchableOpacity
                  key={di}
                  style={dpStyles.dayCell}
                  onPress={() => !day.empty && onSelect(day.dateStr)}
                  disabled={day.empty}
                >
                  {!day.empty && (
                    <View style={[dpStyles.dayCircle, day.dateStr === value && { backgroundColor: primary }]}>
                      <Text style={[dpStyles.dayNum,
                        di === 0 && { color: '#FF6B6B' }, di === 6 && { color: '#74B9FF' },
                        day.dateStr === value && { color: '#fff' },
                      ]}>{day.day}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const dpStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' },
  sheet: { backgroundColor: '#fff', borderRadius: 20, paddingVertical: 16, paddingHorizontal: 12, width: SCREEN_W - 48 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  navBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  navArrow: { fontFamily: FONT_HEADING, fontSize: 26 },
  monthLabel: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#111' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontFamily: FONT_HEADING, fontSize: 15, fontWeight: '700', color: '#bbb', paddingBottom: 6 },
  dayCell: { flex: 1, alignItems: 'center', paddingVertical: 3 },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayNum: { fontFamily: FONT_HEADING, fontSize: 14, color: '#222' },
})

function RegionRow({ label, selected, primary, favorite, onPress, onToggleFavorite }: {
  label: string; selected: boolean; primary: string; favorite: boolean
  onPress: () => void; onToggleFavorite: () => void
}) {
  return (
    <TouchableOpacity style={[rpStyles.row, selected && { backgroundColor: primary + '18' }]} onPress={onPress}>
      <Text style={[rpStyles.rowText, selected && { color: primary, fontWeight: '700' }]} numberOfLines={1}>{label}</Text>
      <View style={rpStyles.rowRight}>
        {selected && <Text style={[rpStyles.check, { color: primary }]}>✓</Text>}
        <TouchableOpacity hitSlop={10} onPress={onToggleFavorite} style={rpStyles.starBtn}>
          <Ionicons name={favorite ? 'star' : 'star-outline'} size={19} color={favorite ? '#FFC94D' : '#ccc'} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  )
}

function RegionPickerModal({ visible, value, primary, onClose, onSelect }: {
  visible: boolean; value: string | null; primary: string
  onClose: () => void; onSelect: (code: string | null) => void
}) {
  const [step, setStep] = useState<'province' | 'city'>('province')
  const [province, setProvince] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const favoriteCodes = useFavoriteRegionsStore(s => s.codes)
  const toggleFavorite = useFavoriteRegionsStore(s => s.toggleFavorite)

  useEffect(() => {
    if (!visible) return
    setSearch('')
    const current = getRegionByCode(value)
    if (current) {
      setProvince(current.province)
      setStep('city')
    } else {
      setProvince(null)
      setStep('province')
    }
  }, [visible, value])

  const cities = province ? getRegionsByProvince(province) : []
  const searchTrimmed = search.trim()
  const searchResults = searchTrimmed
    ? REGIONS.filter(r => r.name.includes(searchTrimmed) || r.fullName.includes(searchTrimmed))
    : []
  const favoriteRegions = favoriteCodes
    .map(code => getRegionByCode(code))
    .filter((r): r is Region => !!r)

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[rpStyles.wrap, { paddingTop: TOP_PAD }]}>
        <View style={rpStyles.header}>
          {step === 'city' && !searchTrimmed ? (
            <TouchableOpacity onPress={() => setStep('province')} style={rpStyles.headerBtn}>
              <Text style={rpStyles.headerBtnText}>‹ 뒤로</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={onClose} style={rpStyles.headerBtn}>
              <Text style={rpStyles.headerBtnText}>취소</Text>
            </TouchableOpacity>
          )}
          <Text style={rpStyles.title}>{step === 'province' ? '시/도 선택' : province}</Text>
          <TouchableOpacity onPress={() => onSelect(null)} style={rpStyles.headerBtn}>
            <Text style={[rpStyles.headerBtnText, { textAlign: 'right' }]}>선택 안함</Text>
          </TouchableOpacity>
        </View>

        <View style={rpStyles.searchWrap}>
          <TextInput
            style={rpStyles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="지역 검색 (예: 강남구)"
            placeholderTextColor="#bbb"
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>

        {searchTrimmed ? (
          <FlatList
            data={searchResults}
            keyExtractor={r => r.code}
            contentContainerStyle={rpStyles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={rpStyles.emptyText}>검색 결과가 없어요</Text>}
            renderItem={({ item }) => (
              <RegionRow
                label={item.fullName}
                selected={item.code === value}
                primary={primary}
                favorite={favoriteCodes.includes(item.code)}
                onPress={() => onSelect(item.code)}
                onToggleFavorite={() => toggleFavorite(item.code)}
              />
            )}
          />
        ) : step === 'province' ? (
          <FlatList
            data={PROVINCES}
            keyExtractor={p => p}
            contentContainerStyle={rpStyles.list}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={favoriteRegions.length > 0 ? (
              <View style={rpStyles.favSection}>
                <Text style={rpStyles.sectionLabel}>즐겨찾기</Text>
                {favoriteRegions.map(item => (
                  <RegionRow
                    key={item.code}
                    label={item.fullName}
                    selected={item.code === value}
                    primary={primary}
                    favorite
                    onPress={() => onSelect(item.code)}
                    onToggleFavorite={() => toggleFavorite(item.code)}
                  />
                ))}
                <Text style={[rpStyles.sectionLabel, { marginTop: 14 }]}>시/도</Text>
              </View>
            ) : null}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={rpStyles.row}
                onPress={() => { setProvince(item); setStep('city') }}
              >
                <Text style={rpStyles.rowText}>{item}</Text>
                <Text style={rpStyles.chevron}>›</Text>
              </TouchableOpacity>
            )}
          />
        ) : (
          <FlatList
            data={cities}
            keyExtractor={r => r.code}
            contentContainerStyle={rpStyles.list}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <RegionRow
                label={item.name}
                selected={item.code === value}
                primary={primary}
                favorite={favoriteCodes.includes(item.code)}
                onPress={() => onSelect(item.code)}
                onToggleFavorite={() => toggleFavorite(item.code)}
              />
            )}
          />
        )}
      </View>
    </Modal>
  )
}

const rpStyles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingBottom: 14,
    borderBottomWidth: 1, borderColor: '#f0f0f0',
  },
  headerBtn: { minWidth: 64, paddingHorizontal: 4, paddingVertical: 4 },
  headerBtnText: { fontFamily: FONT_HEADING, fontSize: 15, color: '#888' },
  title: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#222' },
  searchWrap: { paddingHorizontal: 16, paddingTop: 12 },
  searchInput: {
    fontFamily: FONT_HEADING, fontSize: 15, color: '#222',
    backgroundColor: '#fafafa', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12,
  },
  emptyText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#bbb', textAlign: 'center', marginTop: 24 },
  list: { padding: 16, gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fafafa', borderRadius: 14, padding: 16,
  },
  rowText: { flex: 1, fontFamily: FONT_HEADING, fontSize: 15, color: '#333', marginRight: 8 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chevron: { fontFamily: FONT_HEADING, fontSize: 20, color: '#ccc' },
  check: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700' },
  starBtn: { padding: 2 },
  favSection: { gap: 8, marginBottom: 14 },
  sectionLabel: { fontFamily: FONT_HEADING, fontSize: 13, fontWeight: '700', color: '#bbb', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
})

export default function EventDetailScreen() {
  // edit=1: 날짜별 일정 화면에서 바로 수정으로 들어온 경우 (저장하면 그 화면으로 돌아감)
  const { id, date, category, edit } = useLocalSearchParams<{ id: string; date?: string; category?: string; edit?: string }>()
  const router = useRouter()
  const user = useAuthStore(s => s.user)
  const couple = useCoupleStore(s => s.couple)
  const partner = useCoupleStore(s => s.partner)
  const primary = THEMES[useThemeStore(s => s.themeKey)].color
  const isNew = id === 'new'
  const openedForEdit = edit === '1'

  const insets = useSafeAreaInsets()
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
  const [ideaSearch, setIdeaSearch] = useState('')
  const [eventDate, setEventDate] = useState(date ?? format(new Date(), 'yyyy-MM-dd'))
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
          category: form.category,
          is_completed: false,
          is_recurring: form.isRecurring,
          icon: form.icon || null,
          date_idea_id: form.category === 'anniversary' ? null : (linkedIdea?.id ?? null),
          region_code: regionCode,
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
        if (partner?.push_token) {
          sendPushNotification(partner.push_token, '새 일정이 등록됐어요 💕', `"${form.title}" 일정이 추가됐어요`, { type: 'event', id: created.id })
        }
        router.back()
      } else {
        if (!event) return
        await calendarApi.update(event.id, {
          title: form.title,
          description: form.description,
          event_date: eventDate,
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
        <View style={[styles.editHeader, { paddingTop: TOP_PAD }]}>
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
          {/* ── 편집/등록 헤더: 뒤로 + 저장 ── */}
          <View style={[styles.editHeader, { paddingTop: TOP_PAD }]}>
            <TouchableOpacity onPress={() => router.back()} style={styles.editBackBtn} hitSlop={8}>
              <Ionicons name="chevron-back" size={28} color="#222" />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSave} disabled={saving || !titleValid} hitSlop={8}>
              <Text style={[styles.editSaveText, { color: titleValid && !saving ? primary : '#D5D5D5' }]}>
                {saving ? '저장중...' : '저장'}
              </Text>
            </TouchableOpacity>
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
              {/* 날짜 줄 */}
              <TouchableOpacity style={styles.metaRow} onPress={() => setDatePickerVisible(true)} activeOpacity={0.6}>
                {isAnniversary && (
                  <View style={[styles.metaIcon, { backgroundColor: primary + '18' }]}>
                    <Text style={styles.metaIconText}>{form.icon || ANNIVERSARY_EMOJI}</Text>
                  </View>
                )}
                <Text style={styles.metaText}>{format(new Date(eventDate), 'yyyy년 M월 d일 (E)', { locale: ko })}</Text>
                <Ionicons name="chevron-forward" size={16} color="#999" />
              </TouchableOpacity>

              {/* 기념일이면 아이콘·매년 반복 */}
              {isAnniversary && (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.iconScroll}>
                    <View style={styles.iconRow}>
                      {ANNIVERSARY_ICONS.map(emoji => (
                        <TouchableOpacity
                          key={emoji}
                          style={[styles.iconChip, form.icon === emoji && { borderColor: primary, backgroundColor: primary + '18' }]}
                          onPress={() => setForm(f => ({ ...f, icon: f.icon === emoji ? '' : emoji }))}
                        >
                          <Text style={styles.iconEmoji}>{emoji}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                  <TouchableOpacity
                    style={styles.recurringRow}
                    onPress={() => setForm(f => ({ ...f, isRecurring: !f.isRecurring }))}
                    activeOpacity={0.7}
                  >
                    <View style={styles.recurringInfo}>
                      <Text style={styles.recurringLabel}>매년 반복</Text>
                      <Text style={styles.recurringDesc}>매년 같은 날에 기념일로 표시돼요</Text>
                    </View>
                    <View style={[styles.toggle, form.isRecurring && { backgroundColor: primary }]}>
                      <View style={[styles.toggleThumb, form.isRecurring && styles.toggleThumbOn]} />
                    </View>
                  </TouchableOpacity>
                </>
              )}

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
              {!isAnniversary && (
                <TouchableOpacity style={styles.toolBtn} onPress={() => setIdeaPickerVisible(true)}>
                  <Ionicons name={linkedIdea ? 'heart' : 'heart-outline'} size={20} color={linkedIdea ? primary : '#888'} />
                  <Text style={[styles.toolText, linkedIdea && { color: primary }]}>버킷리스트</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.toolBtn} onPress={() => setRegionPickerVisible(true)}>
                <Ionicons name={regionCode ? 'location' : 'location-outline'} size={20} color={regionCode ? primary : '#888'} />
                <Text style={[styles.toolText, !!regionCode && { color: primary }]}>지역</Text>
              </TouchableOpacity>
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
          <View style={[styles.editHeader, { paddingTop: TOP_PAD }]}>
            <TouchableOpacity onPress={() => router.back()} style={styles.editBackBtn} hitSlop={8}>
              <Ionicons name="chevron-back" size={28} color="#222" />
            </TouchableOpacity>
            <Text style={styles.viewHeaderDate}>{format(new Date(event!.event_date), 'yyyy년 M월 d일 (E)', { locale: ko })}</Text>
            <View style={styles.viewHeaderSpacer} />
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.editContent}
          >
            <EventDetail event={event!} onEdit={() => setEditing(true)} onDeleted={() => router.back()} />
          </ScrollView>
        </>
      )}

      {/* 버킷리스트 피커 */}
      <Modal visible={ideaPickerVisible} animationType="slide" statusBarTranslucent onRequestClose={() => { setIdeaPickerVisible(false); setIdeaSearch('') }}>
        <View style={[styles.pickerWrap, { paddingTop: insets.top }]}>
          <View style={styles.pickerHeader}>
            <TouchableOpacity onPress={() => { setIdeaPickerVisible(false); setIdeaSearch('') }}>
              <Text style={styles.pickerCancel}>취소</Text>
            </TouchableOpacity>
            <Text style={styles.pickerTitle}>버킷리스트</Text>
            <View style={{ width: 40 }} />
          </View>
          <View style={styles.pickerSearchWrap}>
            <TextInput
              style={styles.pickerSearch}
              placeholder="검색..."
              placeholderTextColor="#bbb"
              value={ideaSearch}
              onChangeText={setIdeaSearch}
              clearButtonMode="while-editing"
            />
          </View>
          <FlatList
            data={allIdeas.filter(i => i.title.includes(ideaSearch) || (i.location ?? '').includes(ideaSearch))}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.pickerList}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.pickerEmpty}>버킷리스트가 없어요{'\n'}먼저 버킷리스트 탭에서 추가해보세요 💭</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.pickerItem}
                onPress={() => {
                  setLinkedIdea(item)
                  setForm(f => ({ ...f, title: item.title }))
                  setIdeaPickerVisible(false)
                  setIdeaSearch('')
                }}
              >
                <Text style={styles.pickerItemEmoji}>{DATE_CAT_EMOJI[item.category]}</Text>
                <View style={styles.pickerItemBody}>
                  <Text style={styles.pickerItemTitle}>{item.title}</Text>
                  {item.location ? <Text style={styles.pickerItemSub}>📍 {item.location}</Text> : null}
                </View>
                {item.status === 'completed'
                  ? <Text style={styles.pickerDoneBadge}>완료</Text>
                  : <Text style={styles.pickerChevron}>›</Text>
                }
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>

      <DatePickerModal
        visible={datePickerVisible}
        value={eventDate}
        primary={primary}
        onClose={() => setDatePickerVisible(false)}
        onSelect={d => { setEventDate(d); setDatePickerVisible(false) }}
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
  viewHeaderDate: { fontFamily: FONT_HEADING, fontSize: 17, color: '#222' },
  viewHeaderSpacer: { width: 32 },
  editSaveText: { fontFamily: FONT_HEADING, fontSize: 17, fontWeight: '700', paddingHorizontal: 6 },
  editContent: { paddingHorizontal: CONTENT_PAD, paddingTop: 8, paddingBottom: 32, gap: 16 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  metaIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  metaIconText: { fontSize: 17 },
  metaText: { fontFamily: FONT_HEADING, fontSize: 16, color: '#444' },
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

  // 아이콘 선택
  iconScroll: { marginHorizontal: -CONTENT_PAD },
  iconRow: { flexDirection: 'row', gap: 8, paddingHorizontal: CONTENT_PAD, paddingVertical: 4 },
  iconChip: { width: 48, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: '#ececec', backgroundColor: '#fafafa', alignItems: 'center', justifyContent: 'center' },
  iconEmoji: { fontSize: 24 },

  // 매년 반복 토글
  recurringRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f9f9f9', borderRadius: 14, padding: 16, gap: 12 },
  recurringInfo: { flex: 1 },
  recurringLabel: { fontFamily: FONT_HEADING, fontSize: 15, fontWeight: '600', color: '#333' },
  recurringDesc: { fontFamily: FONT_HEADING, fontSize: 15, color: '#aaa', marginTop: 2 },
  toggle: { width: 46, height: 26, borderRadius: 13, backgroundColor: '#ddd', justifyContent: 'center', paddingHorizontal: 3 },
  toggleThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 2, elevation: 2 },
  toggleThumbOn: { alignSelf: 'flex-end' },

  // 피커 모달
  pickerWrap: { flex: 1, backgroundColor: '#fff' },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderColor: '#f0f0f0' },
  pickerSearchWrap: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: '#f5f5f5' },
  pickerSearch: { fontFamily: FONT_HEADING, fontSize: 15, backgroundColor: '#f7f7f7', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, color: '#333' },
  pickerCancel: { fontFamily: FONT_HEADING, fontSize: 16, color: '#888', minWidth: 40 },
  pickerTitle: { fontFamily: FONT_HEADING, fontSize: 17, fontWeight: '700', color: '#222' },
  pickerList: { padding: 16, gap: 10 },
  pickerEmpty: { fontFamily: FONT_HEADING, textAlign: 'center', color: '#bbb', marginTop: 60, fontSize: 14, lineHeight: 22 },
  pickerItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 16, gap: 12, borderWidth: 1.5, borderColor: '#f0f0f0' },
  pickerItemEmoji: { fontSize: 24 },
  pickerItemBody: { flex: 1 },
  pickerItemTitle: { fontFamily: FONT_HEADING, fontSize: 15, fontWeight: '600', color: '#333' },
  pickerItemSub: { fontFamily: FONT_HEADING, fontSize: 15, color: '#888', marginTop: 2 },
  pickerChevron: { fontFamily: FONT_HEADING, fontSize: 22, color: '#ccc' },
  pickerDoneBadge: { fontFamily: FONT_HEADING, fontSize: 12, color: '#52c41a', backgroundColor: '#f0fff4', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
})
