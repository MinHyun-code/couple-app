import React, { useEffect, useRef, useState } from 'react'
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Dimensions, ViewToken, ActivityIndicator, Linking, Alert,
} from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withSpring, runOnJS } from 'react-native-reanimated'
import { WebView } from 'react-native-webview'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { ConfirmSheet } from '../components/BottomSheet'
import ReelsSheet from '../components/ReelsSheet'
import { REEL_PAGE_JS, parseReelMessage, setReelJs } from '../lib/reelPage'
import { useThemeStore } from '../store'
import type { InstagramLink } from '../types'
import { FONTS, THEMES } from '../theme'

const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = Dimensions.get('window')

// 릴스는 9:16. 화면 폭에 꽉 채우면 요즘 폰은 아래가 조금 남는데, 그 자리에 제목과 버튼을 둔다.
// 잘라서 화면을 다 채우면 영상 양옆 자막이 잘리기 때문에 폭에 맞춘다
const VIDEO_HEIGHT = Math.min(SCREEN_HEIGHT, Math.round((SCREEN_WIDTH * 16) / 9))
const BELOW_VIDEO = SCREEN_HEIGHT - VIDEO_HEIGHT
const TOP_BAR = 58
const INFO_HEIGHT = 84

// /embed/ 위젯은 다른 웹사이트에 박아넣는 카드형 디자인이라 PC스럽게 보인다.
// 게시물 원본 링크를 모바일 UA로 열고, 그 안의 영상만 크게 보여준다 (src/lib/reelPage.ts)
const toCleanUrl = (url: string) => url.trim().split('?')[0].replace(/\/+$/, '') + '/'

const MOBILE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'

const openInstagram = (url: string) =>
  Linking.openURL(toCleanUrl(url)).catch(() => Alert.alert('인스타그램을 열지 못했어요'))

type Props = {
  title: string
  links: InstagramLink[]
  initialIndex: number
  onClose: () => void
  onToggleLike: (url: string) => void
  onAddLink: (url: string, memo: string | null) => void
  onDeleteLink: (url: string) => void
}

// 좌우로 스와이프하면 닫히도록 (세로 스와이프는 릴스 넘기기용이라 건드리지 않음)
const HORIZONTAL_CLOSE_THRESHOLD = 80

export default function ReelViewerScreen({ title, links, initialIndex, onClose, onToggleLike, onAddLink, onDeleteLink }: Props) {
  const insets = useSafeAreaInsets()
  const [index, setIndex] = useState(initialIndex)
  const [sound, setSound] = useState(false) // 한 번 켜면 다음 릴스도 소리가 나온다
  // 등록된 릴스가 하나도 없으면 빈 화면 대신 바로 링크 추가 시트를 띄워준다
  const [showAddModal, setShowAddModal] = useState(links.length === 0)
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null)
  const { color, deep } = THEMES[useThemeStore(s => s.themeKey)]
  const currentIndex = Math.max(0, Math.min(index, links.length - 1)) // 마지막 릴스를 빼면 앞의 것으로
  const sheetOpen = showAddModal || !!deletingUrl

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems.length > 0) setIndex(viewableItems[0].index ?? 0)
  })

  const translateX = useSharedValue(0)

  // 가로로 15px 이상 움직여야 반응하고, 그 전에 세로로 10px 이상 움직이면
  // 이 제스처는 실패 처리되어 FlatList(세로 릴스 넘기기)로 그대로 넘어간다.
  // → 네이티브 스레드에서 방향을 먼저 판정하므로 PanResponder(JS 스레드)처럼 서로 씹히지 않음
  const closeGesture = Gesture.Pan()
    .activeOffsetX([-15, 15])
    .failOffsetY([-10, 10])
    .onUpdate(e => {
      translateX.value = e.translationX
    })
    .onEnd(e => {
      if (Math.abs(e.translationX) > HORIZONTAL_CLOSE_THRESHOLD) {
        const direction = e.translationX > 0 ? 1 : -1
        translateX.value = withTiming(direction * SCREEN_WIDTH, { duration: 200 }, finished => {
          if (finished) runOnJS(onClose)()
        })
      } else {
        translateX.value = withSpring(0)
      }
    })

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }))

  return (
    <GestureDetector gesture={closeGesture}>
      <Animated.View style={[styles.container, animatedStyle]}>
        <FlatList
          data={links}
          keyExtractor={item => item.url}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, i) => ({ length: SCREEN_HEIGHT, offset: SCREEN_HEIGHT * i, index: i })}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={SCREEN_HEIGHT}
          decelerationRate="fast"
          contentInsetAdjustmentBehavior="never"
          onViewableItemsChanged={onViewableItemsChanged.current}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>아직 담아둔 릴스가 없어요</Text>
              <TouchableOpacity style={[styles.solidBtn, { backgroundColor: deep }]} onPress={() => setShowAddModal(true)}>
                <Text style={styles.btnText}>릴스 담기</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item, index: i }) => (
            <View style={styles.slide}>
              <ReelVideo
                url={item.url}
                mounted={Math.abs(i - currentIndex) <= 1}
                active={i === currentIndex && !sheetOpen}
                sound={sound}
                onSound={setSound}
              />
              <View style={[styles.info, { paddingBottom: insets.bottom + Math.max(14, (BELOW_VIDEO - insets.bottom - 48) / 2) }]} pointerEvents="box-none">
                <View style={styles.infoText} pointerEvents="none">
                  <Text style={styles.memo} numberOfLines={2}>{item.memo || title}</Text>
                  {!!item.memo && <Text style={styles.subtitle} numberOfLines={1}>{title}</Text>}
                </View>
                <TouchableOpacity style={styles.icon} onPress={() => onToggleLike(item.url)} accessibilityLabel={item.liked ? '좋아요 취소' : '좋아요'}>
                  <Ionicons name={item.liked ? 'heart' : 'heart-outline'} size={28} color={item.liked ? color : '#fff'} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.icon} onPress={() => openInstagram(item.url)} accessibilityLabel="인스타그램에서 보기">
                  <Ionicons name="logo-instagram" size={25} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity style={styles.icon} onPress={() => setDeletingUrl(item.url)} accessibilityLabel="릴스 빼기">
                  <Ionicons name="trash-outline" size={25} color="#fff" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        />

        {/* 위쪽: 닫기 · 몇 번째 · 담기 */}
        <View style={[styles.topShade, { height: insets.top + TOP_BAR + 30 }]} pointerEvents="none" />
        <View style={[styles.topBar, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
          <View style={styles.side} pointerEvents="box-none">
            <TouchableOpacity style={styles.close} onPress={onClose} hitSlop={8} accessibilityLabel="닫기">
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
          {links.length > 0 && <Text style={styles.count}>{currentIndex + 1} / {links.length}</Text>}
          <View style={[styles.side, styles.right]} pointerEvents="box-none">
            <TouchableOpacity style={styles.pill} onPress={() => setShowAddModal(true)}>
              <Text style={styles.pillText}>릴스 담기</Text>
            </TouchableOpacity>
          </View>
        </View>

        <ReelsSheet
          visible={showAddModal}
          links={links}
          onClose={() => setShowAddModal(false)}
          onAdd={onAddLink}
          onDelete={onDeleteLink}
        />
        <ConfirmSheet
          visible={!!deletingUrl}
          title="이 릴스를 뺄까요?"
          message={'담아둔 목록에서만 빠지고,\n인스타그램 원본은 그대로 있어요.'}
          action="빼기"
          color={deep}
          onClose={() => setDeletingUrl(null)}
          onConfirm={() => { if (deletingUrl) onDeleteLink(deletingUrl); setDeletingUrl(null) }}
        />
      </Animated.View>
    </GestureDetector>
  )
}

// 영상 한 개. loading → video(영상만 꽉 차게) / page(영상을 못 찾아 인스타그램 화면 그대로) / error
function ReelVideo({ url, mounted, active, sound, onSound }: {
  url: string
  mounted: boolean
  active: boolean
  sound: boolean
  onSound: (on: boolean) => void
}) {
  const insets = useSafeAreaInsets()
  const web = useRef<WebView<{}>>(null)
  const [mode, setMode] = useState<'loading' | 'video' | 'page' | 'error'>('loading')
  const [state, setState] = useState({ muted: true, paused: false })

  useEffect(() => { if (!mounted) setMode('loading') }, [mounted])
  useEffect(() => { web.current?.injectJavaScript(setReelJs(active, sound)) }, [active, sound])

  const onMessage = (data: string) => {
    const m = parseReelMessage(data)
    if (!m) return
    if (m.type === 'ready') web.current?.injectJavaScript(setReelJs(active, sound))
    if (m.type === 'page') setMode('page')
    if (m.type === 'video') {
      setMode('video')
      setState({ muted: m.muted, paused: m.paused })
      if (active && m.muted === sound) onSound(!m.muted) // 영상을 눌러 소리를 켠 경우
    }
  }

  if (!mounted) return null
  if (mode === 'error') return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>영상을 불러오지 못했어요</Text>
      <TouchableOpacity style={styles.solidBtn} onPress={() => setMode('loading')}>
        <Text style={styles.btnText}>다시 불러오기</Text>
      </TouchableOpacity>
    </View>
  )

  // 인스타그램 화면을 그대로 보여줄 때는 위아래 버튼에 가리지 않게 안쪽에 넣는다
  const frame = mode === 'page'
    ? { top: insets.top + TOP_BAR, height: SCREEN_HEIGHT - insets.top - TOP_BAR - insets.bottom - INFO_HEIGHT }
    : { top: 0, height: VIDEO_HEIGHT }

  return (
    <>
      <View style={[styles.frame, frame]}>
        <WebView<{}>
          ref={web}
          source={{ uri: toCleanUrl(url) }}
          style={[styles.webview, mode === 'loading' && styles.hidden]}
          userAgent={MOBILE_USER_AGENT}
          injectedJavaScript={REEL_PAGE_JS}
          onMessage={e => onMessage(e.nativeEvent.data)}
          onError={() => setMode('error')}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          scrollEnabled={mode === 'page'}
          nestedScrollEnabled={mode === 'page'}
          bounces={false}
          overScrollMode="never"
        />
        {mode === 'loading' && <View style={styles.center} pointerEvents="none"><ActivityIndicator color="#fff" /></View>}
        {mode === 'video' && active && state.paused && (
          <View style={styles.center} pointerEvents="none">
            <View style={styles.play}><Ionicons name="play" size={34} color="#fff" style={styles.playIcon} /></View>
          </View>
        )}
      </View>
      {/* 영상 끝이 뚝 끊겨 보이지 않게 이어준다. 화면이 짧은 폰은 제목이 영상 위에 겹쳐서 더 넓게 어둡게 한다 */}
      {mode !== 'page' && <View style={[styles.bottomShade, BELOW_VIDEO > INFO_HEIGHT ? { bottom: BELOW_VIDEO, height: 72 } : { bottom: 0, height: 240 }]} pointerEvents="none" />}
      {mode === 'video' && active && state.muted && !state.paused && (
        <View style={[styles.mute, { bottom: Math.max(BELOW_VIDEO, insets.bottom + INFO_HEIGHT) + 14 }]} pointerEvents="none">
          <Ionicons name="volume-mute" size={16} color="#fff" />
          <Text style={styles.muteText}>눌러서 소리 켜기</Text>
        </View>
      )}
    </>
  )
}

const BG = '#0b0b0d'
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  slide: { height: SCREEN_HEIGHT, backgroundColor: BG },

  frame: { position: 'absolute', left: 0, right: 0, backgroundColor: '#000', overflow: 'hidden' },
  webview: { flex: 1, backgroundColor: '#000' },
  hidden: { opacity: 0 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  play: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.42)' },
  playIcon: { marginLeft: 5 },
  mute: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6,
    height: 36, borderRadius: 18, paddingHorizontal: 14, backgroundColor: 'rgba(0,0,0,0.5)',
  },
  muteText: { fontFamily: FONTS.semi, fontSize: 14, color: '#fff' },

  topShade: {
    position: 'absolute', top: 0, left: 0, right: 0,
    backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.55), rgba(0,0,0,0))',
  },
  bottomShade: {
    position: 'absolute', left: 0, right: 0,
    backgroundImage: 'linear-gradient(to top, rgba(11,11,13,1), rgba(11,11,13,0))',
  },

  topBar: {
    position: 'absolute', top: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20,
  },
  side: { flex: 1, alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  close: { width: 44, height: 38, justifyContent: 'center' },
  count: { fontFamily: FONTS.bold, fontSize: 16, color: '#fff' },
  pill: { backgroundColor: 'rgba(255,255,255,0.24)', borderRadius: 12, paddingHorizontal: 13, paddingVertical: 9 },
  pillText: { fontFamily: FONTS.semi, fontSize: 14, color: '#fff' },

  info: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 10,
  },
  infoText: { flex: 1, minWidth: 0, paddingRight: 8 },
  memo: { fontFamily: FONTS.bold, color: '#fff', fontSize: 18, lineHeight: 24 },
  subtitle: { fontFamily: FONTS.medium, color: 'rgba(255,255,255,0.78)', fontSize: 14, marginTop: 2 },
  icon: { width: 46, height: 48, alignItems: 'center', justifyContent: 'center' },

  empty: { height: SCREEN_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 14 },
  emptyText: { fontFamily: FONTS.semi, color: '#B5AEB2', fontSize: 15 },
  solidBtn: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.16)' },
  btnText: { fontFamily: FONTS.semi, color: '#fff', fontSize: 15 },
})
