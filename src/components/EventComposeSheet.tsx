import React, { useEffect, useRef, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert, Dimensions, Keyboard } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { format } from 'date-fns'
import BottomSheet, { SheetHeader } from './BottomSheet'
import ToolChip from './ToolChip'
import SortablePhotoGrid from './SortablePhotoGrid'
import { DatePickerModal, IdeaPickerModal, RegionPickerModal } from './EventPickers'
import { calendarApi, dateApi, mediaApi } from '../lib/api'
import { coupleNames, parseDay } from '../lib/calendarTab'
import { sendPushNotification } from '../lib/notifications'
import { pickPhotos } from '../lib/photos'
import { getRegionByCode } from '../data/regions'
import { useAuthStore, useCoupleStore, useThemeStore } from '../store'
import { calendarColors, COLORS, FONTS } from '../theme'
import type { DateIdea } from '../types'

const SHEET_PAD = 20
const todayStr = () => format(new Date(), 'yyyy-MM-dd')

// 캘린더 아래 입력창을 누르면 올라오는 일정 등록 창
// 제목만 적어도 되고, 저장하면 보고 있던 캘린더(나 / 우리)에 들어간다
export default function EventComposeSheet({ visible, owner: initialOwner, pickDateFirst, onClose, onSaved }: {
  visible: boolean
  owner: 'me' | 'us'
  pickDateFirst?: boolean // "오늘" 버튼으로 열었으면 날짜부터 고른다
  onClose: () => void
  onSaved: (date: string) => void
}) {
  const user = useAuthStore(s => s.user)
  const couple = useCoupleStore(s => s.couple)
  const partner = useCoupleStore(s => s.partner)
  const themeKey = useThemeStore(s => s.themeKey)

  const [owner, setOwner] = useState(initialOwner)
  const [isAnniversary, setIsAnniversary] = useState(false)
  const [title, setTitle] = useState('')
  const [memo, setMemo] = useState('')
  const [date, setDate] = useState(todayStr)
  const [photos, setPhotos] = useState<string[]>([])
  const [idea, setIdea] = useState<DateIdea | null>(null)
  const [regionCode, setRegionCode] = useState<string | null>(null)
  const [isRecurring, setIsRecurring] = useState(false)

  const [ideas, setIdeas] = useState<DateIdea[]>([])
  const [picker, setPicker] = useState<'date' | 'idea' | 'region' | null>(null)
  const [loadingPhotos, setLoadingPhotos] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  const { color, soft, deep } = calendarColors(themeKey)[owner]
  const names = coupleNames(couple, user, partner)
  // 버킷리스트 연결은 "우리" 일정에만
  const canLinkIdea = owner === 'us' && !isAnniversary

  const reset = () => {
    setIsAnniversary(false); setTitle(''); setMemo(''); setDate(todayStr()); setPhotos([])
    setIdea(null); setRegionCode(null); setIsRecurring(false)
  }

  useEffect(() => {
    if (!visible) { setPicker(null); return }
    setOwner(initialOwner)
    // 적던 내용이 없으면 날짜를 오늘로 다시 맞춘다 (앱을 켜둔 채 날이 바뀐 경우)
    if (!title && !memo && photos.length === 0) setDate(todayStr())
    if (couple) dateApi.getAll(couple.id).then(list => setIdeas(list.filter(i => i.status !== 'completed'))).catch(() => {})
    if (!pickDateFirst) return
    const timer = setTimeout(() => setPicker('date'), 350) // 창이 다 올라온 뒤에 연다
    return () => clearTimeout(timer)
  }, [visible])

  const addPhotos = async () => {
    Keyboard.dismiss()
    setLoadingPhotos(true)
    try {
      const uris = await pickPhotos()
      setPhotos(prev => [...prev, ...uris])
    } catch (e: any) {
      Alert.alert('오류', e.message)
    } finally {
      setLoadingPhotos(false)
    }
  }

  const save = async () => {
    if (!title.trim() || !couple || !user || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      const created = await calendarApi.create({
        couple_id: couple.id,
        created_by: user.id,
        title: title.trim(),
        description: memo.trim() || null,
        event_date: date,
        category: isAnniversary ? 'anniversary' : 'date',
        is_completed: false,
        is_recurring: isAnniversary && isRecurring,
        icon: null,
        date_idea_id: canLinkIdea ? idea?.id ?? null : null,
        region_code: regionCode,
        ...(owner === 'me' ? { owner_id: user.id } : {}),
      })
      // 일정은 이미 저장됐으니 사진이 실패해도 창을 닫는다 (다시 저장하면 일정이 두 개가 됨)
      try {
        await Promise.all(photos.map((uri, i) => mediaApi.uploadImage(created.id, user.id, uri, i)))
      } catch (e: any) {
        Alert.alert('사진을 다 올리지 못했어요', `일정은 저장됐어요. 일정에서 사진을 다시 추가해주세요.\n\n${e.message}`)
      }
      // 개인 일정은 상대에게 알리지 않는다
      if (owner === 'us' && partner?.push_token) {
        sendPushNotification(partner.push_token, '새 일정이 등록됐어요 💕', `"${created.title}" 일정이 추가됐어요`, { type: 'event', id: created.id })
      }
      reset()
      onSaved(date)
      onClose()
    } catch (e: any) {
      Alert.alert('저장하지 못했어요', e.message)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const day = parseDay(date)
  const dateLabel = date === todayStr() ? '오늘'
    : format(day, day.getFullYear() === new Date().getFullYear() ? 'M월 d일' : 'yyyy년 M월 d일')

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <SheetHeader action="저장" color={deep} disabled={!title.trim() || loadingPhotos} busy={saving} onAction={save}>
        <View style={styles.kinds}>
          {([['일정', false], ['기념일', true]] as const).map(([label, value]) => (
            <TouchableOpacity key={label} onPress={() => setIsAnniversary(value)} hitSlop={8}>
              <Text style={[styles.kind, isAnniversary === value && styles.kindOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </SheetHeader>

      <ScrollView
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!dragging}
        showsVerticalScrollIndicator={false}
      >
        <TextInput
          style={styles.title}
          value={title}
          onChangeText={setTitle}
          placeholder={isAnniversary ? '어떤 날인가요?' : owner === 'us' ? '함께할 일정을 적어보세요' : '새 일정을 적어보세요'}
          placeholderTextColor="#A8979F"
          selectionColor={color}
          autoFocus={!pickDateFirst}
        />
        <TextInput
          style={styles.memo}
          value={memo}
          onChangeText={setMemo}
          placeholder="내용 (선택)"
          placeholderTextColor="#A8979F"
          selectionColor={color}
          multiline
          textAlignVertical="top"
        />

        {photos.length > 0 && (
          <View style={styles.photos}>
            <SortablePhotoGrid
              width={Dimensions.get('window').width - SHEET_PAD * 2}
              photos={photos.map(uri => ({ key: uri, uri, onRemove: () => setPhotos(prev => prev.filter(u => u !== uri)) }))}
              primary={deep}
              addDisabled={loadingPhotos}
              onAdd={addPhotos}
              onReorder={setPhotos}
              onDragStateChange={setDragging}
            />
            {photos.length > 1 && <Text style={styles.hint}>사진을 길게 눌러 끌면 순서가 바뀌어요</Text>}
          </View>
        )}

        <View style={styles.tools}>
          <ToolChip icon="calendar-outline" label={dateLabel} active soft={soft} deep={deep} onPress={() => { Keyboard.dismiss(); setPicker('date') }} />
          <ToolChip
            icon="image-outline"
            label={loadingPhotos ? '불러오는 중' : photos.length > 0 ? `${photos.length}장` : '사진'}
            active={photos.length > 0} soft={soft} deep={deep}
            onPress={() => { if (!loadingPhotos) addPhotos() }}
          />
          {canLinkIdea && (
            <ToolChip
              icon={idea ? 'heart' : 'heart-outline'} label={idea?.title ?? '버킷리스트'}
              active={!!idea} soft={soft} deep={deep}
              onPress={() => { Keyboard.dismiss(); setPicker('idea') }} onClear={() => setIdea(null)}
            />
          )}
          {isAnniversary && (
            <ToolChip icon="repeat-outline" label="매년 반복" active={isRecurring} soft={soft} deep={deep} onPress={() => setIsRecurring(v => !v)} />
          )}
          <ToolChip
            icon={regionCode ? 'location' : 'location-outline'} label={getRegionByCode(regionCode)?.name ?? '지역'}
            active={!!regionCode} soft={soft} deep={deep}
            onPress={() => { Keyboard.dismiss(); setPicker('region') }} onClear={() => setRegionCode(null)}
          />
        </View>
      </ScrollView>

      {/* 어느 캘린더에 넣을지: 누르면 우리 ↔ 나 */}
      <TouchableOpacity style={styles.owner} onPress={() => setOwner(o => (o === 'us' ? 'me' : 'us'))} accessibilityLabel="넣을 캘린더 바꾸기">
        <Ionicons name={owner === 'us' ? 'heart' : 'person'} size={15} color={color} />
        <Text style={styles.ownerText}>{owner === 'us' ? '우리' : names.me} 캘린더</Text>
        <Ionicons name="swap-horizontal" size={15} color={COLORS.sub} />
      </TouchableOpacity>

      <DatePickerModal
        visible={picker === 'date'} value={date} primary={color}
        onClose={() => setPicker(null)}
        onSelect={d => { setDate(d); setPicker(null) }}
      />
      <RegionPickerModal
        visible={picker === 'region'} value={regionCode} primary={color}
        onClose={() => setPicker(null)}
        onSelect={code => { setRegionCode(code); setPicker(null) }}
      />
      <IdeaPickerModal
        visible={picker === 'idea'} ideas={ideas}
        onClose={() => setPicker(null)}
        onSelect={picked => { setIdea(picked); setTitle(picked.title); setPicker(null) }}
      />
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  kinds: { flexDirection: 'row', gap: 16 },
  kind: { fontFamily: FONTS.bold, fontSize: 16, color: '#B9AAB1' },
  kindOn: { color: COLORS.ink },
  scroll: { flexGrow: 0 },
  title: { fontFamily: FONTS.bold, fontSize: 21, color: COLORS.ink, paddingVertical: 4, paddingHorizontal: 0 },
  memo: {
    fontFamily: FONTS.medium, fontSize: 16, lineHeight: 24, color: COLORS.body,
    minHeight: 56, maxHeight: 140, paddingHorizontal: 0, paddingTop: 6, paddingBottom: 6,
  },
  photos: { marginTop: 8 },
  hint: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.sub, marginTop: 9 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, marginBottom: 12 },
  owner: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'stretch',
    borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 12, paddingBottom: 2,
  },
  ownerText: { fontFamily: FONTS.semi, fontSize: 15, color: COLORS.ink },
})
