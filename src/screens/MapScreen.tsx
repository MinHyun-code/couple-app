import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, FlatList, Pressable,
  ActivityIndicator, Keyboard, LayoutChangeEvent, GestureResponderEvent, Animated, Dimensions, PanResponder
} from 'react-native'
import { ResumableZoom, fitContainer, type ResumableZoomRefType, type PanGestureEvent } from 'react-native-zoom-toolkit'
import type { GestureStateChangeEvent, LongPressGestureHandlerEventPayload } from 'react-native-gesture-handler'
import { useSharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { useRouter, useFocusEffect } from 'expo-router'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { calendarApi } from '../lib/api'
import { useCoupleStore, useThemeStore } from '../store'
import { REGIONS, REGION_VIEWBOX, REGION_VIEWBOX_SIZE, getRegionBBox, findRegionAtPoint, warmUpRegionRings, type Region } from '../data/regions'
import MapTiles, { type MapTilesRef, type MapView } from '../components/MapTiles'
import type { CalendarEvent } from '../types'
import { FONT_HEADING, THEMES } from '../theme'

const MAX_SCALE = 8
const SCREEN_H = Dimensions.get('window').height
// 화면에 실제로 보이는 선 굵기(pt). 배율에 따라 두 값 사이를 선형 보간 (최대 축소 -> 최대 확대)
const STROKE_AT_MIN_ZOOM = 0.3
const STROKE_AT_MAX_ZOOM = 0.5
const SELECTED_STROKE_AT_MIN_ZOOM = 1.8
const SELECTED_STROKE_AT_MAX_ZOOM = 1.2

const strokesAt = (scale: number) => {
  const progress = (scale - 1) / (MAX_SCALE - 1)
  return {
    strokeWidth: STROKE_AT_MIN_ZOOM + (STROKE_AT_MAX_ZOOM - STROKE_AT_MIN_ZOOM) * progress,
    selectedStrokeWidth: SELECTED_STROKE_AT_MIN_ZOOM + (SELECTED_STROKE_AT_MAX_ZOOM - SELECTED_STROKE_AT_MIN_ZOOM) * progress,
  }
}

// 전체 지도는 2배 크기로 그려 두고 줄여서 보여준다 (손가락으로 움직이는 동안 덜 흐리게)
const BASE_RESOLUTION = 2

// 지역 도형들. 확대/이동으로 화면이 다시 그려질 때 바뀐 게 없으면 건너뛰도록 memo
const RegionPaths = React.memo(function RegionPaths({ regions, eventsByRegion, primary, deep, strokeWidth, selected, selectedStrokeWidth }: {
  regions: Region[]
  eventsByRegion: Record<string, CalendarEvent[]>
  primary: string
  deep: string
  strokeWidth: number
  selected: Region | null
  selectedStrokeWidth: number
}) {
  return (
    <>
      {regions.map(r => (
        <Path
          key={r.code}
          d={r.d}
          fill={eventsByRegion[r.code]?.length ? primary : '#E7E1DC'}
          stroke="#fff"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {selected && (
        <Path
          d={selected.d}
          fill="none"
          stroke={deep}
          strokeWidth={selectedStrokeWidth}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </>
  )
})

export default function MapScreen() {
  const router = useRouter()
  const couple = useCoupleStore(s => s.couple)
  const coupleId = couple?.id
  const { color: primary, deep, bg } = THEMES[useThemeStore(s => s.themeKey)]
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
    const state = zoomRef.current?.getState()
    if (!state) return
    tilesRef.current?.settle({ scale: state.scale, translateX: state.translateX, translateY: state.translateY })
  }
  const handleSettled = (view: MapView) =>
    setSettled(prev => (Math.abs(prev.scale - view.scale) < 0.001 ? prev : view))

  const { strokeWidth, selectedStrokeWidth } = strokesAt(settledScale)
  // 전체 지도는 배율만큼 늘어나면서 선도 같이 굵어지므로 그만큼 나눠서 그린다
  const baseStrokeRatio = BASE_RESOLUTION / settledScale

  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null)
  const [sheetVisible, setSheetVisible] = useState(false)
  const sheetAnim = useRef(new Animated.Value(SCREEN_H)).current
  const [searchText, setSearchText] = useState('')
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 })

  const loadEvents = useCallback(async () => {
    if (!coupleId) return
    setLoading(true)
    try {
      const data = await calendarApi.getAllWithRegion(coupleId)
      setEvents(data)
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

  const filledCodes = useMemo(() => new Set(Object.keys(eventsByRegion)), [eventsByRegion])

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

  // 어두운 배경은 애니메이션 없이 즉시 나타나고 사라짐, 시트만 슬라이드
  const openSheet = useCallback((region: Region) => {
    setSelectedRegion(region)
    setSheetVisible(true)
    Animated.spring(sheetAnim, { toValue: 0, useNativeDriver: true, bounciness: 3, speed: 14 }).start()
  }, [sheetAnim])

  const closeSheet = useCallback(() => {
    Animated.timing(sheetAnim, { toValue: SCREEN_H, duration: 240, useNativeDriver: true }).start(() => {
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

  const selectRegionAt = useCallback((absoluteX: number, absoluteY: number) => {
    if (fittedSize.width === 0) return
    const child = absoluteToChild(absoluteX, absoluteY)
    if (!child) return
    const { x, y } = childToViewBox(child.x, child.y)
    const region = findRegionAtPoint(x, y)
    if (region) openSheet(region)
  }, [fittedSize.width, mapOrigin, openSheet])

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
    const regionSize = Math.max(bbox.maxX - bbox.minX, bbox.maxY - bbox.minY) * childScale
    const desiredSize = 0.22 * Math.min(mapSize.width, mapSize.height)
    const targetScale = Math.min(Math.max(desiredSize / Math.max(regionSize, 1), 1.6), 4.5)

    zoomRef.current?.zoom(targetScale, { x: bbox.cx * childScale, y: bbox.cy * childScale })
    // 확대 애니메이션(0.3초)이 끝난 뒤 새로 그린다
    scheduleRedraw(380)
  }, [fittedSize.width, mapSize, openSheet])

  const showWholeMap = () => {
    zoomRef.current?.reset(true)
    scheduleRedraw(380)
  }

  const handleSelectSearch = (region: Region) => {
    Keyboard.dismiss()
    setSearchText('')
    focusOnRegion(region)
  }

  return (
    <View style={[styles.container, { backgroundColor: bg }]}>
      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="지역 검색 (예: 강남구)"
          placeholderTextColor="#bbb"
          value={searchText}
          onChangeText={setSearchText}
          returnKeyType="search"
        />
        {searchText.length > 0 && (
          <TouchableOpacity style={styles.searchClear} onPress={() => setSearchText('')}>
            <Text style={styles.searchClearText}>✕</Text>
          </TouchableOpacity>
        )}
        {searchResults.length > 0 && (
          <View style={styles.searchDropdown}>
            <FlatList
              data={searchResults}
              keyExtractor={r => r.code}
              keyboardShouldPersistTaps="always"
              style={{ maxHeight: 260 }}
              renderItem={({ item }) => (
                <TouchableOpacity style={styles.searchResultRow} onPress={() => handleSelectSearch(item)}>
                  <Text style={styles.searchResultEmoji}>📍</Text>
                  <Text style={styles.searchResultText}>{item.fullName}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        )}
      </View>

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
                      eventsByRegion={eventsByRegion}
                      primary={primary}
                      deep={deep}
                      strokeWidth={strokeWidth * baseStrokeRatio}
                      selected={selectedRegion}
                      selectedStrokeWidth={selectedStrokeWidth * baseStrokeRatio}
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
                filledCodes={filledCodes}
                selectedCode={selectedRegion?.code ?? null}
                primary={primary}
                deep={deep}
                strokesAt={strokesAt}
                onSettled={handleSettled}
              />
            )}
            {settledScale > 1.01 && (
              <TouchableOpacity style={styles.wholeMapButton} onPress={showWholeMap}>
                <Text style={[styles.wholeMapText, { color: deep }]}>전체 지도</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {sheetVisible && (
        <>
          <Pressable style={styles.overlay} onPress={closeSheet} />
          <Animated.View style={[styles.sheet, { transform: [{ translateY: sheetAnim }] }]}>
            <View style={styles.handleArea} {...sheetPan.panHandlers}>
              <View style={styles.handle} />
            </View>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{selectedRegion?.fullName}</Text>
            </View>
            <FlatList
              data={selectedEvents}
              keyExtractor={item => item.id}
              contentContainerStyle={styles.eventList}
              ListEmptyComponent={<Text style={styles.emptyText}>이 지역의 일정이 없어요</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.eventCard}
                  onPress={() => { closeSheet(); router.push(`/event/${item.id}` as any) }}
                >
                  {item.category === 'anniversary' && !!item.icon && <Text style={styles.eventEmoji}>{item.icon}</Text>}
                  <View style={styles.eventBody}>
                    <Text style={styles.eventTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.eventDate}>{format(new Date(item.event_date), 'yyyy년 M월 d일 (E)', { locale: ko })}</Text>
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </TouchableOpacity>
              )}
            />
          </Animated.View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  searchWrap: { paddingHorizontal: 16, marginTop: 12, marginBottom: 10, position: 'relative', zIndex: 20 },
  searchInput: {
    fontFamily: FONT_HEADING, fontSize: 15, color: '#333',
    backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16, paddingRight: 40,
    height: 48, textAlignVertical: 'center',
    borderWidth: 1.5, borderColor: '#f0ebe8',
  },
  searchClear: { position: 'absolute', right: 28, top: 10, padding: 6 },
  searchClearText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#bbb' },
  searchDropdown: {
    position: 'absolute', top: 52, left: 16, right: 16,
    backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: '#f0ebe8',
    shadowColor: '#3D2C3B', shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
    elevation: 6, overflow: 'hidden',
  },
  searchResultRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 13,
    borderBottomWidth: 1, borderColor: '#f5f5f5',
  },
  searchResultEmoji: { fontSize: 13 },
  searchResultText: { fontFamily: FONT_HEADING, fontSize: 14, color: '#333' },

  wholeMapButton: {
    position: 'absolute', top: 8, right: 8, paddingHorizontal: 14, paddingVertical: 9,
    backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: '#f0ebe8',
  },
  wholeMapText: { fontFamily: FONT_HEADING, fontSize: 13 },

  mapWrap: {
    flex: 1, marginHorizontal: 12, marginBottom: 12, borderRadius: 18, overflow: 'hidden',
    backgroundColor: '#fff', padding: 6,
    shadowColor: '#3D2C3B', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },

  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 30 },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 30,
    backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 4, maxHeight: '75%',
  },
  handleArea: { paddingVertical: 10, alignItems: 'center' },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#e0e0e0' },
  sheetHeader: {
    alignItems: 'center',
    paddingHorizontal: 20, marginBottom: 8,
  },
  sheetTitle: { fontFamily: FONT_HEADING, fontSize: 18, color: '#111' },
  eventList: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  eventCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#fff', borderRadius: 14, padding: 14,
    borderWidth: 1.5, borderColor: '#f0f0f0', gap: 12,
  },
  eventEmoji: { fontSize: 22 },
  eventBody: { flex: 1 },
  eventTitle: { fontFamily: FONT_HEADING, fontSize: 15, fontWeight: '600', color: '#222' },
  eventDate: { fontFamily: FONT_HEADING, fontSize: 15, color: '#aaa', marginTop: 2 },
  chevron: { fontFamily: FONT_HEADING, fontSize: 22, color: '#ccc' },
  emptyText: { fontFamily: FONT_HEADING, textAlign: 'center', color: '#bbb', fontSize: 14, lineHeight: 22, marginTop: 20 },
})
