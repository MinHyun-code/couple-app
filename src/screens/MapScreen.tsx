import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, FlatList, Pressable,
  ActivityIndicator, LayoutChangeEvent, GestureResponderEvent, Animated, Dimensions, PanResponder
} from 'react-native'
import { ResumableZoom, fitContainer, type ResumableZoomRefType, type PanGestureEvent } from 'react-native-zoom-toolkit'
import type { GestureStateChangeEvent, LongPressGestureHandlerEventPayload } from 'react-native-gesture-handler'
import { useSharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter, useFocusEffect } from 'expo-router'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { calendarApi } from '../lib/api'
import { parseDay } from '../lib/calendarTab'
import { useCoupleStore, useThemeStore } from '../store'
import { REGIONS, REGION_VIEWBOX, REGION_VIEWBOX_SIZE, getRegionBBox, findRegionAtPoint, warmUpRegionRings, type Region } from '../data/regions'
import BottomSheet from '../components/BottomSheet'
import QuickBar from '../components/QuickBar'
import RegionOutline from '../components/RegionOutline'
import MapTiles, { EMPTY_REGION, type MapTilesRef, type MapView } from '../components/MapTiles'
import type { CalendarEvent } from '../types'
import { COLORS, FONTS, THEMES, visitLevel, visitShades } from '../theme'

const MAX_SCALE = 8
const SCREEN_H = Dimensions.get('window').height
// 전체 지도에서 지역 사이 경계선 굵기(pt). 확대하면 지도와 같은 비율로 커진다.
// 확대가 끝난 뒤에도 그 굵기 그대로 그려야 선이 갑자기 얇아지지 않는다.
const BORDER_WIDTH = 0.25
// 선택한 지역 테두리는 배율과 상관없이 항상 같은 굵기
const OUTLINE_WIDTH = 1.5

// 이 지역 일정 중 가장 최근 사진
const photoOf = (list: CalendarEvent[]) => {
  for (const e of list) {
    const image = e.media?.find(m => m.media_type === 'image')
    if (image) return image.thumbnail_url ?? image.url
  }
  return null
}

// 전체 지도는 2배 크기로 그려 두고 줄여서 보여준다 (손가락으로 움직이는 동안 덜 흐리게)
const BASE_RESOLUTION = 2

// 지역 도형들. 확대/이동으로 화면이 다시 그려질 때 바뀐 게 없으면 건너뛰도록 memo
const RegionPaths = React.memo(function RegionPaths({ regions, visits, shades, background, strokeWidth }: {
  regions: Region[]
  visits: Record<string, number>
  shades: [string, string, string]
  background: string
  strokeWidth: number
}) {
  return (
    <>
      {regions.map(r => {
        const level = visitLevel(visits[r.code] ?? 0)
        return (
        <Path
          key={r.code}
          d={r.d}
          fill={level === 0 ? EMPTY_REGION : shades[level - 1]}
          stroke={background}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        )
      })}
    </>
  )
})

// 이 지역이 화면에서 이보다 작으면(pt) 손가락으로 누르기 어려워서 먼저 그 근처를 확대한다 (서울의 구 등)
const TAPPABLE = 18

export default function MapScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const couple = useCoupleStore(s => s.couple)
  const coupleId = couple?.id
  const themeKey = useThemeStore(s => s.themeKey)
  const { color: primary, deep, bg } = THEMES[themeKey]
  const shades = useMemo(() => visitShades(themeKey), [themeKey])
  const zoomRef = useRef<ResumableZoomRefType>(null)
  // 확대는 이미 그려진 그림을 늘리는 방식이라 선이 흐려지고 깨진다.
  // 그래서 배율이 정해지면 화면 해상도의 조각으로 그린 MapTiles를 위에 덮는다.
  const tilesRef = useRef<MapTilesRef>(null)
  useEffect(() => warmUpRegionRings(), [])
  const [settled, setSettled] = useState<MapView>({ scale: 1, translateX: 0, translateY: 0 })
  const settledScale = settled.scale
  const live = useSharedValue<MapView>({ scale: 1, translateX: 0, translateY: 0 })
  const handleZoomUpdate = (state: MapView) => {
    'worklet'
    live.value = { scale: state.scale, translateX: state.translateX, translateY: state.translateY }
  }
  // 확대 애니메이션이 끝나면 그 배율로 새로 그린다. 이동은 MapTiles가 알아서 처리
  const redrawTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelRedraw = () => {
    if (redrawTimer.current) clearTimeout(redrawTimer.current)
    redrawTimer.current = null
  }
  const scheduleRedraw = (delay: number) => {
    cancelRedraw()
    redrawTimer.current = setTimeout(redrawSharpMap, delay)
  }
  useEffect(() => cancelRedraw, [])
  const redrawSharpMap = () => {
    zooming.current = false
    const state = zoomRef.current?.getState()
    if (!state) return
    tilesRef.current?.settle({ scale: state.scale, translateX: state.translateX, translateY: state.translateY })
  }
  // 선택한 지역 테두리를 그려 둘 배율 (확대 중이면 도착할 배율)
  const [outlineScale, setOutlineScale] = useState(1)
  const zooming = useRef(false)
  const handleSettled = (view: MapView) => {
    setSettled(prev => (Math.abs(prev.scale - view.scale) < 0.001 ? prev : view))
    if (!zooming.current) setOutlineScale(view.scale) // 이미 다음 확대를 시작했으면 그 배율을 유지
  }

  // 선택한 지역 테두리와 도착할 화면의 선명한 지도를 먼저 그려 두고 확대를 시작한다
  const [zoomTo, setZoomTo] = useState<{ scale: number; center: { x: number; y: number } } | null>(null)
  const startZoom = useCallback((scale: number, center: { x: number; y: number }) => {
    cancelRedraw()
    zooming.current = true
    setOutlineScale(scale)
    setZoomTo({ scale, center })
  }, [])
  useEffect(() => {
    if (!zoomTo) return
    let started = false
    const start = () => {
      if (started) return
      started = true
      zoomRef.current?.zoom(zoomTo.scale, zoomTo.center)
      scheduleRedraw(380) // 확대 애니메이션(0.3초)이 끝난 뒤 마무리
    }
    // zoom()이 도착할 자리. 지도 밖으로 나가지 않게 제한하는 것까지 똑같이 계산한다
    const { scale, center } = zoomTo
    const target = (at: number, child: number, container: number) => {
      const bound = Math.max(0, child * scale - container) / 2
      const offset = (child / 2 - Math.min(child, Math.max(0, at))) * scale
      return Math.min(bound, Math.max(-bound, offset))
    }
    tilesRef.current?.prepare({
      scale,
      translateX: target(center.x, fittedSize.width, mapSize.width),
      translateY: target(center.y, fittedSize.height, mapSize.height),
    }, start)
    const fallback = setTimeout(start, 300) // 그리는 게 늦어져도 오래 기다리지 않는다
    return () => {
      started = true
      clearTimeout(fallback)
    }
  }, [zoomTo])


  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null)
  const [sheetVisible, setSheetVisible] = useState(false)
  const sheetAnim = useRef(new Animated.Value(SCREEN_H)).current
  const [searchVisible, setSearchVisible] = useState(false)
  const [showList, setShowList] = useState(false)
  const [sort, setSort] = useState<'often' | 'recent'>('often')
  const [searchText, setSearchText] = useState('')
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 })

  const loadEvents = useCallback(async () => {
    if (!coupleId) return
    setLoading(true)
    try {
      const data = await calendarApi.getAllWithRegion(coupleId)
      // 함께 다녀온 곳만: 개인 일정과 아직 오지 않은 일정은 뺀다
      const today = format(new Date(), 'yyyy-MM-dd')
      setEvents(data.filter(e => !e.owner_id && e.event_date <= today))
    } catch {} finally {
      setLoading(false)
    }
  }, [coupleId])

  useFocusEffect(useCallback(() => { loadEvents() }, [loadEvents]))

  const eventsByRegion = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {}
    events.forEach(e => {
      if (!e.region_code) return
      ;(map[e.region_code] ??= []).push(e)
    })
    return map
  }, [events])

  const visits = useMemo(
    () => Object.fromEntries(Object.entries(eventsByRegion).map(([code, list]) => [code, list.length])),
    [eventsByRegion]
  )
  // 다녀온 곳 목록 (일정은 최근 날짜 순으로 들어 있어서 첫 번째가 마지막으로 간 날)
  const places = useMemo(() => Object.entries(eventsByRegion)
    .flatMap(([code, list]) => {
      const region = REGIONS.find(r => r.code === code)
      return region ? [{ region, count: list.length, last: list[0].event_date, photo: photoOf(list) }] : []
    })
    .sort((a, b) => (sort === 'often' ? b.count - a.count : 0) || b.last.localeCompare(a.last)), [eventsByRegion, sort])

  const searchResults = useMemo(() => {
    const q = searchText.trim()
    if (!q) return []
    return REGIONS.filter(r => r.name.includes(q) || r.fullName.includes(q)).slice(0, 20)
  }, [searchText])

  const selectedEvents = selectedRegion ? (eventsByRegion[selectedRegion.code] ?? []) : []

  const mapContainerRef = useRef<View>(null)
  const [mapOrigin, setMapOrigin] = useState({ x: 0, y: 0 })

  const handleMapLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setMapSize({ width, height })
    mapContainerRef.current?.measureInWindow((x, y) => setMapOrigin({ x, y }))
  }

  // Svg를 컨테이너에 맞춘 실제 렌더 크기 (ResumableZoom의 좌표계는 이 자식 크기 기준)
  const fittedSize = mapSize.width > 0
    ? fitContainer(REGION_VIEWBOX_SIZE.width / REGION_VIEWBOX_SIZE.height, mapSize)
    : { width: 0, height: 0 }

  const childToViewBox = (x: number, y: number) => ({
    x: x * (REGION_VIEWBOX_SIZE.width / fittedSize.width),
    y: y * (REGION_VIEWBOX_SIZE.height / fittedSize.height),
  })

  // 지도는 그대로 두고 시트만 아래에서 올라온다
  const openSheet = useCallback((region: Region) => {
    setSelectedRegion(region)
    setSheetVisible(true)
    Animated.spring(sheetAnim, { toValue: 0, useNativeDriver: true, bounciness: 3, speed: 14 }).start()
  }, [sheetAnim])

  const closeSheet = useCallback(() => {
    Animated.timing(sheetAnim, { toValue: SCREEN_H, duration: 240, useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return // 닫히는 중에 다른 지역을 눌러 다시 열린 경우
      setSheetVisible(false)
      setSelectedRegion(null)
    })
  }, [sheetAnim])

  // 시트 상단 손잡이(가로 막대) 영역을 아래로 드래그해서 닫을 수 있도록
  const sheetPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) sheetAnim.setValue(g.dy)
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 80 || g.vy > 1.2) {
          closeSheet()
        } else {
          Animated.spring(sheetAnim, { toValue: 0, useNativeDriver: true, bounciness: 3, speed: 14 }).start()
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(sheetAnim, { toValue: 0, useNativeDriver: true, bounciness: 3, speed: 14 }).start()
      },
    })
  ).current

  // RNGH는 제스처로 인해 뷰 자체가 변형(transform)될 때는 e.x/e.y 대신 절대 좌표(absoluteX/Y)를
  // 쓰라고 명시하고 있음. 확대된 상태에서 e.x/e.y를 쓰면 좌표가 어긋나 탭이 무시되는 문제가 있어
  // 화면 절대 좌표 + 현재 변형 상태(getState)로 직접 컨텐츠 좌표를 역산한다.
  const absoluteToChild = (absoluteX: number, absoluteY: number) => {
    const state = zoomRef.current?.getState()
    if (!state) return null
    const viewportX = absoluteX - mapOrigin.x
    const viewportY = absoluteY - mapOrigin.y
    return {
      x: (viewportX - state.containerSize.width / 2 - state.translateX) / state.scale + state.childSize.width / 2,
      y: (viewportY - state.containerSize.height / 2 - state.translateY) / state.scale + state.childSize.height / 2,
    }
  }

  // 확대하지 않았을 때 이 지역이 차지하는 크기(pt)
  const regionSizeOnScreen = (region: Region) => {
    const bbox = getRegionBBox(region.code)
    if (!bbox || fittedSize.width === 0) return 0
    return Math.max(bbox.maxX - bbox.minX, bbox.maxY - bbox.minY) * (fittedSize.width / REGION_VIEWBOX_SIZE.width)
  }

  const selectRegionAt = (absoluteX: number, absoluteY: number) => {
    if (fittedSize.width === 0) return
    const child = absoluteToChild(absoluteX, absoluteY)
    if (!child) return
    const { x, y } = childToViewBox(child.x, child.y)
    const region = findRegionAtPoint(x, y)
    if (!region) return
    const scale = zoomRef.current?.getState().scale ?? 1
    const size = regionSizeOnScreen(region)
    if (size && size * scale < TAPPABLE && scale < MAX_SCALE - 0.1) {
      // 너무 작은 곳: 누른 자리를 먼저 확대하고, 거기서 다시 고르게 한다
      closeSheet()
      startZoom(Math.min(MAX_SCALE, Math.max(4, 44 / size)), child)
      return
    }
    focusOnRegion(region)
  }

  const handleMapTap = (e: GestureResponderEvent) => selectRegionAt(e.nativeEvent.pageX, e.nativeEvent.pageY)

  // ResumableZoom 내부에서 팬(pan) 제스처가 탭보다 먼저 활성화되면서 탭이 씹히는 경우가 있어,
  // 이동량이 거의 없는 팬 종료도 탭으로 취급해 지역 선택을 보정한다.
  // 확대한 상태에서는 정밀하게 지역을 조준하느라 손가락이 의도치 않게 더 움직이는 경우가 많아
  // 임계값을 넉넉하게 잡는다 (너무 타이트하면 탭이 팬으로 씹혀서 아예 반응이 없는 것처럼 느껴짐).
  const handlePanEnd = (e: PanGestureEvent) => {
    const moved = Math.abs(e.translationX) + Math.abs(e.translationY)
    if (moved < 20) selectRegionAt(e.absoluteX, e.absoluteY)
    const state = zoomRef.current?.getState()
    if (state) tilesRef.current?.prepareFling(state, e.velocityX, e.velocityY)
  }

  // 조금 오래 누르면 Pressable 대신 라이브러리의 롱프레스가 터치를 가져가므로 그것도 탭으로 취급한다.
  const handleMapLongPress = (e: GestureStateChangeEvent<LongPressGestureHandlerEventPayload>) =>
    selectRegionAt(e.absoluteX, e.absoluteY)

  const focusOnRegion = useCallback((region: Region) => {
    openSheet(region)
    const bbox = getRegionBBox(region.code)
    if (!bbox || fittedSize.width === 0) return

    const childScale = fittedSize.width / REGION_VIEWBOX_SIZE.width
    const regionSize = regionSizeOnScreen(region)
    const desiredSize = 0.22 * Math.min(mapSize.width, mapSize.height)
    const targetScale = Math.min(Math.max(desiredSize / Math.max(regionSize, 1), 1.6), MAX_SCALE)

    // 시트가 아래쪽을 가리므로 지역이 화면 위쪽에 오도록 중심을 조금 아래로 잡는다
    const below = (mapSize.height * 0.22) / targetScale
    startZoom(targetScale, { x: bbox.cx * childScale, y: bbox.cy * childScale + below })
  }, [fittedSize.width, mapSize, openSheet, startZoom])

  const showWholeMap = () => {
    closeSheet()
    setZoomTo(null) // 아직 시작 안 한 확대는 취소
    zoomRef.current?.reset(true)
    scheduleRedraw(380)
  }

  const handleSelectSearch = (region: Region) => {
    setSearchVisible(false)
    setShowList(false)
    setSearchText('')
    setTimeout(() => focusOnRegion(region), 250) // 창이 닫힌 뒤에 확대가 보이게
  }

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <TouchableOpacity style={styles.top} onPress={() => setShowList(true)} disabled={places.length === 0} activeOpacity={0.7}>
        <View style={styles.topRow}>
          <Text style={styles.topText}>
            {places.length === 0 ? '함께 간 곳을 채워보세요' : <>함께 <Text style={{ fontFamily: FONTS.extra, color: deep }}>{places.length}곳</Text>에 다녀왔어요</>}
          </Text>
          {places.length > 0 && <Ionicons name="chevron-forward" size={18} color={COLORS.sub} />}
        </View>
        {places.length === 0
          ? <Text style={styles.legendText}>일정에 지역을 넣으면 지도에 색이 칠해져요</Text>
          : (
            <View style={styles.legend}>
              {['1번', '2~3번', '4번 이상'].map((label, i) => (
                <View key={label} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: shades[i] }]} />
                  <Text style={styles.legendText}>{label}</Text>
                </View>
              ))}
            </View>
          )}
      </TouchableOpacity>

      {loading && events.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={primary} />
        </View>
      ) : (
        <View style={styles.mapWrap}>
          <View ref={mapContainerRef} style={{ flex: 1 }} onLayout={handleMapLayout}>
            {fittedSize.width > 0 && (
              <ResumableZoom
                ref={zoomRef}
                maxScale={MAX_SCALE}
                pinchEnabled={false} // 확대는 지역 검색으로만
                tapsEnabled={false} // 두 번 탭 확대도 같이 꺼지도록 끄고, 탭은 아래 Pressable이 받음
                onPanEnd={handlePanEnd}
                onLongPress={handleMapLongPress}
                longPressDuration={260}
                onUpdate={handleZoomUpdate}
              >
                {/* 전체 지도. 확대/탭 좌표 계산은 이 크기를 기준으로 하므로 바깥 크기는 고정 */}
                <Pressable style={fittedSize} onPress={handleMapTap}>
                  <Svg
                    pointerEvents="none"
                    viewBox={REGION_VIEWBOX}
                    width={fittedSize.width * BASE_RESOLUTION}
                    height={fittedSize.height * BASE_RESOLUTION}
                    style={{
                      position: 'absolute',
                      left: (fittedSize.width * (1 - BASE_RESOLUTION)) / 2,
                      top: (fittedSize.height * (1 - BASE_RESOLUTION)) / 2,
                      transform: [{ scale: 1 / BASE_RESOLUTION }],
                    }}
                  >
                    <RegionPaths
                      regions={REGIONS}
                      visits={visits}
                      shades={shades}
                      background={bg}
                      strokeWidth={BORDER_WIDTH * BASE_RESOLUTION}
                    />
                  </Svg>
                </Pressable>
              </ResumableZoom>
            )}
            {/* 확대했을 때 위에 덮는 선명한 지도 (터치는 아래 지도가 받음) */}
            {fittedSize.width > 0 && (
              <MapTiles
                ref={tilesRef}
                live={live}
                mapSize={mapSize}
                fittedSize={fittedSize}
                visits={visits}
                shades={shades}
                background={bg}
                borderWidth={BORDER_WIDTH}
                onSettled={handleSettled}
              />
            )}
            {fittedSize.width > 0 && selectedRegion && (
              <RegionOutline
                key={selectedRegion.code}
                region={selectedRegion}
                drawnScale={outlineScale}
                live={live}
                mapSize={mapSize}
                fittedSize={fittedSize}
                color={deep}
                strokeWidth={OUTLINE_WIDTH}
              />
            )}
            {settledScale > 1.01 && (
              <TouchableOpacity style={styles.wholeMapButton} onPress={showWholeMap}>
                <Ionicons name="contract-outline" size={16} color={deep} />
                <Text style={[styles.wholeMapText, { color: deep }]}>전체 지도</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {!sheetVisible && <QuickBar icon="search" placeholder="지역을 검색해보세요" color={primary} onPress={() => setSearchVisible(true)} />}

      {/* 누른 지역에서 보낸 날들 */}
      {sheetVisible && (
        <Animated.View style={[styles.sheet, { transform: [{ translateY: sheetAnim }] }]}>
          <View style={styles.handleArea} {...sheetPan.panHandlers}>
            <View style={styles.handle} />
            <View style={styles.sheetHead}>
              <View style={styles.flex1}>
                <Text style={styles.sheetTitle}>{selectedRegion?.name}</Text>
                <Text style={styles.sheetSub}>
                  {selectedRegion?.province}{selectedEvents.length > 0 ? `, ${selectedEvents.length}번 다녀왔어요` : ''}
                </Text>
              </View>
              <TouchableOpacity onPress={closeSheet} hitSlop={12} accessibilityLabel="닫기">
                <Ionicons name="close" size={24} color={COLORS.sub} />
              </TouchableOpacity>
            </View>
          </View>
          <FlatList
            data={selectedEvents}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.eventList}
            ListEmptyComponent={<Text style={styles.emptyText}>아직 함께 간 적이 없어요</Text>}
            renderItem={({ item }) => {
              const photo = photoOf([item])
              return (
                <TouchableOpacity style={styles.eventRow} onPress={() => router.push(`/event/${item.id}` as any)} activeOpacity={0.7}>
                  {photo && <Image source={{ uri: photo }} style={styles.eventPhoto} contentFit="cover" cachePolicy="memory-disk" />}
                  <View style={styles.flex1}>
                    <Text style={styles.eventTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.eventDate}>{format(parseDay(item.event_date), 'yyyy년 M월 d일 (E)', { locale: ko })}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.faint} />
                </TouchableOpacity>
              )
            }}
          />
        </Animated.View>
      )}

      {/* 다녀온 곳 목록: 지도 상태를 유지하려고 위에 덮어서 보여준다 */}
      {showList && (
        <View style={[styles.listCover, { backgroundColor: bg, paddingTop: insets.top }]}>
          <TouchableOpacity style={styles.backRow} onPress={() => setShowList(false)} accessibilityLabel="뒤로">
            <Ionicons name="chevron-back" size={26} color={COLORS.ink} />
            <Text style={styles.backTitle}>함께 간 곳 {places.length}곳</Text>
          </TouchableOpacity>
          <View style={styles.sortRow}>
            {([['often', '자주 간 순'], ['recent', '최근 순']] as const).map(([key, label]) => (
              <TouchableOpacity key={key} onPress={() => setSort(key)} hitSlop={8}>
                <Text style={[styles.sortText, sort === key && styles.sortOn]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <FlatList
            data={places}
            keyExtractor={item => item.region.code}
            contentContainerStyle={styles.placeList}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.placeRow} onPress={() => handleSelectSearch(item.region)} activeOpacity={0.7}>
                <View style={styles.flex1}>
                  <Text style={styles.eventTitle} numberOfLines={1}>{item.region.name}</Text>
                  <Text style={styles.eventDate}>{item.region.province}</Text>
                </View>
                {item.photo && <Image source={{ uri: item.photo }} style={styles.placePhoto} contentFit="cover" cachePolicy="memory-disk" />}
                <Text style={[styles.placeCount, { color: deep }]}>{item.count}번</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}

      <BottomSheet visible={searchVisible} withKeyboard onClose={() => setSearchVisible(false)}>
        <View style={styles.searchField}>
          <Ionicons name="search" size={20} color={COLORS.sub} />
          <TextInput
            style={styles.searchInput}
            placeholder="지역 검색 (예: 강남구)"
            placeholderTextColor={COLORS.sub}
            selectionColor={primary}
            value={searchText}
            onChangeText={setSearchText}
            returnKeyType="search"
            clearButtonMode="while-editing"
            autoFocus
          />
        </View>
        <FlatList
          data={searchResults}
          keyExtractor={r => r.code}
          keyboardShouldPersistTaps="always"
          style={styles.searchList}
          ListEmptyComponent={searchText.trim() ? <Text style={styles.emptyText}>검색 결과가 없어요</Text> : undefined}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.searchRow} onPress={() => handleSelectSearch(item)}>
              <Text style={styles.eventTitle}>{item.fullName}</Text>
              {!!visits[item.code] && <Text style={[styles.placeCount, { color: deep }]}>{visits[item.code]}번</Text>}
            </TouchableOpacity>
          )}
        />
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex1: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  top: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  topText: { fontFamily: FONTS.semi, fontSize: 19, color: COLORS.ink },
  legend: { flexDirection: 'row', gap: 14, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 11, height: 11, borderRadius: 4 },
  legendText: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.sub, marginTop: 1 },

  mapWrap: { flex: 1, paddingHorizontal: 4, marginBottom: 74, overflow: 'hidden' }, // 아래 검색창 자리
  wholeMapButton: {
    position: 'absolute', top: 8, left: 14, flexDirection: 'row', alignItems: 'center', gap: 6,
    height: 38, paddingHorizontal: 13, backgroundColor: '#fff', borderRadius: 13,
    shadowColor: COLORS.ink, shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  wholeMapText: { fontFamily: FONTS.bold, fontSize: 14 },

  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0, maxHeight: '55%',
    backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26,
    shadowColor: COLORS.ink, shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 10,
  },
  handleArea: { paddingTop: 10, paddingHorizontal: 20, paddingBottom: 6 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#E8DAE0', alignSelf: 'center', marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center' },
  sheetTitle: { fontFamily: FONTS.bold, fontSize: 21, color: COLORS.ink },
  sheetSub: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub, marginTop: 1 },
  eventList: { paddingHorizontal: 20, paddingBottom: 16 },
  eventRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: COLORS.line },
  eventPhoto: { width: 60, height: 60, borderRadius: 13, backgroundColor: COLORS.field },
  eventTitle: { fontFamily: FONTS.semi, fontSize: 16, color: COLORS.ink },
  eventDate: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.sub, marginTop: 2 },
  emptyText: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.sub, paddingVertical: 20 },

  listCover: { ...StyleSheet.absoluteFill },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 56, paddingHorizontal: 14 },
  backTitle: { fontFamily: FONTS.bold, fontSize: 20, color: COLORS.ink },
  sortRow: { flexDirection: 'row', gap: 16, paddingHorizontal: 20, paddingBottom: 6 },
  sortText: { fontFamily: FONTS.semi, fontSize: 15, color: '#A8979F' },
  sortOn: { fontFamily: FONTS.bold, color: COLORS.ink },
  placeList: { paddingHorizontal: 20, paddingBottom: 24 },
  placeRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  placePhoto: { width: 46, height: 46, borderRadius: 13, backgroundColor: COLORS.field },
  placeCount: { minWidth: 34, textAlign: 'right', fontFamily: FONTS.bold, fontSize: 16 },

  searchField: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, borderRadius: 14, backgroundColor: COLORS.field, paddingHorizontal: 16 },
  searchInput: { flex: 1, height: 52, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.ink },
  searchList: { height: 280, marginTop: 6 },
  searchRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: COLORS.line },
})
