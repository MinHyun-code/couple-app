import React, { useState, useEffect, useRef } from 'react'
import {
  View, Text, TouchableOpacity, Pressable, StyleSheet,
  Alert, ActivityIndicator, ScrollView, Dimensions, Modal
} from 'react-native'
import { Gallery, useImageResolution, fitContainer } from 'react-native-zoom-toolkit'
import Animated, { runOnJS, FadeIn, ZoomIn } from 'react-native-reanimated'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { SkeletonBlock } from './EventDetailSkeleton'
import { calendarApi } from '../lib/api'
import { useThemeStore } from '../store'
import { lastDay, shortRange } from '../lib/eventDates'
import { FONT_HEADING, THEMES } from '../theme'
import { getRegionByCode } from '../data/regions'
import type { CalendarEvent, EventMedia, DateCategory } from '../types'

const { width: SCREEN_W } = Dimensions.get('window')
export const CONTENT_PAD = 22
// 상세 화면 사진 카드: 여러 장이면 다음 사진이 오른쪽에 살짝 보이게 폭을 줄임
const PHOTO_GAP = 10
const PHOTO_PEEK = 28
const photoCardW = (count: number) => SCREEN_W - CONTENT_PAD * 2 - (count > 1 ? PHOTO_PEEK : 0)
const PHOTO_CARD_H = Math.round((SCREEN_W - CONTENT_PAD * 2) * 0.9)

// 일정은 '일반 일정'과 '기념일' 두 가지로만 보여준다
// (예전에 저장된 여행·일상·특별 분류는 DB에 남아 있지만 화면에는 표시하지 않음)
export const DATE_CAT_EMOJI: Record<DateCategory, string> = {
  restaurant: '🍽️', travel: '✈️', activity: '🎯', movie: '🎬', home: '🏠', other: '💫'
}

function GalleryImageItem({ uri }: { uri: string }) {
  const { width, height } = Dimensions.get('window')
  const { resolution } = useImageResolution({ uri })
  const size = resolution
    ? fitContainer(resolution.width / resolution.height, { width, height })
    : { width, height: 1 }
  return (
    <Image source={{ uri }} style={size} contentFit="contain" cachePolicy="memory-disk" />
  )
}

function ImageSlide({ uri, width, label, onPress, onError, onReady }: { uri: string; width: number; label?: string; onPress: () => void; onError: () => void; onReady?: () => void }) {
  const [imgLoading, setImgLoading] = useState(true)
  return (
    <TouchableOpacity style={[slideStyles.slide, { width }]} onPress={onPress} activeOpacity={0.9}>
      <Image
        source={{ uri }}
        style={slideStyles.image}
        contentFit="cover"
        cachePolicy="memory-disk"
        onLoadEnd={() => { setImgLoading(false); onReady?.() }}
        onError={() => { setImgLoading(false); onError(); onReady?.() }}
      />
      {imgLoading && (
        <SkeletonBlock style={slideStyles.loader} />
      )}
      {label && (
        <View style={slideStyles.counter}>
          <Text style={slideStyles.counterText}>{label}</Text>
        </View>
      )}
    </TouchableOpacity>
  )
}

const slideStyles = StyleSheet.create({
  slide: { height: PHOTO_CARD_H, borderRadius: 18, overflow: 'hidden', backgroundColor: '#f2f2f2' },
  image: { width: '100%', height: '100%' },
  counter: {
    position: 'absolute', top: 12, right: 12,
    paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  counterText: { fontFamily: FONT_HEADING, fontSize: 12, color: '#fff' },
  loader: { ...StyleSheet.absoluteFill, borderRadius: 18 },
})

// 상세 화면 ··· 메뉴: 버튼 바로 아래에 뜨는 드롭다운 (수정 / 삭제) → 삭제는 가운데 확인 카드
function MoreMenuPopover({ visible, anchor, title, primary, onClose, onEdit, onDelete }: {
  visible: boolean
  anchor: { top: number; right: number }
  title: string
  primary: string
  onClose: () => void
  onEdit: () => void
  onDelete: () => Promise<void>
}) {
  const [step, setStep] = useState<'menu' | 'confirm'>('menu')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => { if (visible) { setStep('menu'); setDeleting(false) } }, [visible])

  const handleConfirmDelete = async () => {
    setDeleting(true)
    try {
      await onDelete()
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      {step === 'menu' ? (
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <Animated.View
            entering={FadeIn.duration(140)}
            style={[menuStyles.popover, { top: anchor.top, right: anchor.right }]}
          >
            <TouchableOpacity style={menuStyles.item} onPress={onEdit} activeOpacity={0.5}>
              <Ionicons name="pencil" size={17} color="#4A4A4A" />
              <Text style={menuStyles.itemText}>수정</Text>
            </TouchableOpacity>
            <TouchableOpacity style={menuStyles.item} onPress={() => setStep('confirm')} activeOpacity={0.5}>
              <Ionicons name="trash" size={17} color="#4A4A4A" />
              <Text style={menuStyles.itemText}>삭제</Text>
            </TouchableOpacity>
          </Animated.View>
        </Pressable>
      ) : (
        <Pressable style={menuStyles.dim} onPress={deleting ? undefined : onClose}>
          <Animated.View entering={ZoomIn.springify().damping(18).stiffness(260)} style={menuStyles.dialog}>
            <Pressable onPress={e => e.stopPropagation()}>
              <Text style={menuStyles.dialogTitle}>이 일정을 삭제할까요?</Text>
              <Text style={menuStyles.dialogDesc} numberOfLines={2}>"{title}"과 사진이 모두 사라져요</Text>
              <View style={menuStyles.dialogBtns}>
                <TouchableOpacity style={[menuStyles.dialogBtn, menuStyles.cancelBtn]} onPress={onClose} disabled={deleting}>
                  <Text style={menuStyles.cancelText}>취소</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[menuStyles.dialogBtn, { backgroundColor: primary }]}
                  onPress={handleConfirmDelete}
                  disabled={deleting}
                >
                  {deleting
                    ? <ActivityIndicator color="#fff" />
                    : <Text style={menuStyles.deleteText}>삭제</Text>}
                </TouchableOpacity>
              </View>
            </Pressable>
          </Animated.View>
        </Pressable>
      )}
    </Modal>
  )
}

const menuStyles = StyleSheet.create({
  popover: {
    position: 'absolute', minWidth: 150,
    backgroundColor: '#fff', borderRadius: 18,
    paddingVertical: 8, paddingHorizontal: 6,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14 },
  itemText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#333' },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  dialog: { width: '100%', maxWidth: 340, backgroundColor: '#fff', borderRadius: 22, padding: 22 },
  dialogTitle: { fontFamily: FONT_HEADING, fontSize: 16, color: '#222' },
  dialogDesc: { fontFamily: FONT_HEADING, fontSize: 13, color: '#999', marginTop: 8, lineHeight: 20 },
  dialogBtns: { flexDirection: 'row', gap: 8, marginTop: 22 },
  dialogBtn: { flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { backgroundColor: '#F2F2F2' },
  cancelText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#666' },
  deleteText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#fff' },
})

// 사진 전체 화면 보기 (index가 null이면 닫힘). 닫을 때 마지막으로 보던 사진 번호를 넘겨준다
export function PhotoViewer({ images, index, onClose }: {
  images: EventMedia[]
  index: number | null
  onClose: (lastIndex: number) => void
}) {
  const [current, setCurrent] = useState(0)
  useEffect(() => { if (index !== null) setCurrent(index) }, [index])

  const close = () => onClose(current)
  // 확대된 사진을 아래로 드래그하면 닫기
  const handleVerticalPull = (e: { translateY: number; released: boolean; velocityY: number }) => {
    'worklet'
    if (e.released) {
      const shouldClose = Math.abs(e.translateY) > 100 || Math.abs(e.velocityY) > 800
      if (shouldClose) runOnJS(close)()
    }
  }

  return (
    <Modal visible={index !== null} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      {index !== null && (
        <View style={styles.imageViewerBg}>
          <Gallery
            data={images}
            keyExtractor={m => m.id}
            initialIndex={index}
            onIndexChange={setCurrent}
            onVerticalPull={handleVerticalPull}
            renderItem={m => <GalleryImageItem uri={m.url} />}
          />
          {images.length > 1 && (
            <View style={styles.viewerDotsRow}>
              {images.map((_, i) => (
                <View key={i} style={[styles.viewerDot, i === current && styles.viewerDotActive]} />
              ))}
            </View>
          )}
          <TouchableOpacity style={styles.imageViewerClose} onPress={close}>
            <Text style={styles.imageViewerCloseText}>✕</Text>
          </TouchableOpacity>
        </View>
      )}
    </Modal>
  )
}

// 일정 한 개의 조회 화면 내용 (제목·메모·태그·사진·수정/삭제 메뉴)
// 일정 상세(app/event/[id].tsx)와 날짜별 일정(app/day/[date].tsx)이 같이 쓴다
export default function EventDetail({ event, readOnly, onEdit, onDeleted }: {
  event: CalendarEvent
  readOnly?: boolean // 상대의 개인 일정: 보기만 가능
  onEdit: () => void
  onDeleted: () => void
}) {
  const primary = THEMES[useThemeStore(s => s.themeKey)].color
  const [viewingIdx, setViewingIdx] = useState<number | null>(null)
  const carouselRef = useRef<React.ComponentRef<typeof ScrollView>>(null)

  // ··· 버튼 위치를 재서 드롭다운을 버튼 바로 아래에 띄움
  const [menuVisible, setMenuVisible] = useState(false)
  const [menuAnchor, setMenuAnchor] = useState({ top: 100, right: 16 })
  const moreBtnRef = useRef<React.ComponentRef<typeof View>>(null)
  const openMenu = () => {
    const btn = moreBtnRef.current
    if (!btn) { setMenuVisible(true); return }
    btn.measureInWindow((x, y, w, h) => {
      // 화면 아래쪽에 있는 일정이면 메뉴가 잘리지 않게 위로 올림
      const top = Math.min(y + h + 8, Dimensions.get('window').height - 150)
      setMenuAnchor({ top, right: Math.max(SCREEN_W - (x + w) - 4, 12) })
      setMenuVisible(true)
    })
  }

  const deleteEvent = async () => {
    try {
      await calendarApi.delete(event.id)
      setMenuVisible(false)
      onDeleted()
    } catch (e: any) {
      Alert.alert('오류', e.message)
    }
  }

  const isAnniversary = event.category === 'anniversary'
  const idea = isAnniversary ? null : event.date_idea
  const images = (event.media ?? []).filter(m => m.media_type === 'image')
  const cardW = photoCardW(images.length)

  return (
    <View style={styles.wrap}>
      {/* (예전에 아이콘을 고른 기념일이면 아이콘) 제목 + ··· (수정/삭제 메뉴) / 메모 */}
      <View style={styles.viewBody}>
        <View style={styles.titleRow}>
          {isAnniversary && !!event.icon && (
            <View style={[styles.titleIcon, { backgroundColor: primary + '18' }]}>
              <Text style={styles.titleIconText}>{event.icon}</Text>
            </View>
          )}
          <Text style={styles.title}>{event.title}</Text>
          {!readOnly && (
            <TouchableOpacity ref={moreBtnRef} onPress={openMenu} hitSlop={10} style={styles.moreBtn}>
              <Ionicons name="ellipsis-horizontal" size={20} color="#999" />
            </TouchableOpacity>
          )}
        </View>
        {lastDay(event) > event.event_date && <Text style={[styles.range, { color: primary }]}>{shortRange(event.event_date, lastDay(event))}</Text>}
        {event.description ? <Text style={styles.desc}>{event.description}</Text> : null}
      </View>

      {/* 연결된 버킷리스트 / 지역 태그 */}
      {(idea || event.region_code) && (
        <View style={styles.tagRow}>
          {idea && (
            <View style={[styles.tag, { backgroundColor: primary + '14' }]}>
              <Text style={[styles.tagText, { color: primary }]} numberOfLines={1}>
                {DATE_CAT_EMOJI[idea.category]} {idea.title}
              </Text>
            </View>
          )}
          {event.region_code && (
            <View style={[styles.tag, { backgroundColor: primary + '14' }]}>
              <Text style={[styles.tagText, { color: primary }]} numberOfLines={1}>
                📍 {getRegionByCode(event.region_code)?.fullName}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* 사진: 둥근 카드 캐러셀 — 여러 장이면 다음 사진이 살짝 보임, 카드마다 "1/3" 표시 */}
      {images.length > 0 && (
        <ScrollView
          ref={carouselRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardW + PHOTO_GAP}
          snapToAlignment="start"
          decelerationRate="fast"
          style={styles.carousel}
          contentContainerStyle={styles.carouselContent}
        >
          {images.map((m, idx) => (
            <ImageSlide
              key={m.id}
              uri={m.url}
              width={cardW}
              label={images.length > 1 ? `${idx + 1}/${images.length}` : undefined}
              onPress={() => setViewingIdx(idx)}
              onError={() => Alert.alert('이미지 로드 오류', `URL: ${m.url}\n\nSupabase Storage 버킷(event-images)이 public으로 설정됐는지 확인해주세요.`)}
            />
          ))}
        </ScrollView>
      )}

      {/* 닫을 때 캐러셀도 보고 있던 사진으로 맞춤 */}
      <PhotoViewer
        images={images}
        index={viewingIdx}
        onClose={last => {
          setViewingIdx(null)
          carouselRef.current?.scrollTo({ x: last * (cardW + PHOTO_GAP), animated: false })
        }}
      />

      <MoreMenuPopover
        visible={menuVisible}
        anchor={menuAnchor}
        title={event.title}
        primary={primary}
        onClose={() => setMenuVisible(false)}
        onEdit={() => { setMenuVisible(false); onEdit() }}
        onDelete={deleteEvent}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  titleIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  titleIconText: { fontSize: 17 },
  moreBtn: { padding: 4 },
  viewBody: { gap: 20, paddingTop: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontFamily: FONT_HEADING, fontSize: 19, color: '#222' },
  range: { fontFamily: FONT_HEADING, fontSize: 14, marginTop: 4 },
  desc: { fontFamily: FONT_HEADING, fontSize: 14, color: '#555', lineHeight: 22 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, maxWidth: '100%' },
  tagText: { fontFamily: FONT_HEADING, fontSize: 14, flexShrink: 1 },
  // 화면 끝까지 넘기되 카드는 본문 여백에 맞춰 시작
  carousel: { marginHorizontal: -CONTENT_PAD, marginTop: 4 },
  carouselContent: { paddingHorizontal: CONTENT_PAD, gap: PHOTO_GAP },

  imageViewerBg: { flex: 1, backgroundColor: '#000' },
  imageViewerClose: { position: 'absolute', top: 56, right: 20, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  imageViewerCloseText: { color: '#fff', fontSize: 16 },
  viewerDotsRow: { position: 'absolute', bottom: 40, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  viewerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  viewerDotActive: { backgroundColor: '#fff', width: 18, borderRadius: 3 },
})
