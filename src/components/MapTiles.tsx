import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { PixelRatio, View } from 'react-native'
import Reanimated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { visitLevel } from '../theme'
import { REGION_VIEWBOX_SIZE, getRegionPiecesInRect } from '../data/regions'

export type MapView = { scale: number; translateX: number; translateY: number }
type Size = { width: number; height: number }
type Range = { c0: number; c1: number; r0: number; r1: number }

const TILE = 256 // 조각 한 변(pt)
const OVERLAP = 1 // 조각 사이에 실금이 보이지 않게 살짝 겹침
const MAX_TILES = 40 // 메모리 한도. 넘으면 화면에서 먼 조각부터 버림
const PIXEL = PixelRatio.get()
export const EMPTY_REGION = '#EAE0DC' // 아직 안 간 곳

const keyOf = (c: number, r: number) => `${c}/${r}`

// 지금 화면에 걸치는 조각 범위
function visibleRange(view: MapView, drawnScale: number, map: Size, fitted: Size): Range {
  'worklet'
  const ratio = view.scale / drawnScale
  const left = ((fitted.width * view.scale - map.width) / 2 - view.translateX) / ratio
  const top = ((fitted.height * view.scale - map.height) / 2 - view.translateY) / ratio
  return {
    c0: Math.floor(left / TILE),
    c1: Math.floor((left + map.width / ratio) / TILE),
    r0: Math.floor(top / TILE),
    r1: Math.floor((top + map.height / ratio) / TILE),
  }
}

const MapTile = React.memo(function MapTile({ col, row, unit, visits, shades, background, strokeWidth }: {
  col: number
  row: number
  unit: number // 화면 1pt = viewBox 몇
  visits: Record<string, number> // 지역 코드 → 다녀온 횟수
  shades: [string, string, string] // 1번, 2~3번, 4번 이상
  background: string
  strokeWidth: number
}) {
  const size = TILE + OVERLAP * 2
  const x = (col * TILE - OVERLAP) * unit
  const y = (row * TILE - OVERLAP) * unit
  const w = size * unit
  // 잘린 면의 선이 조각 안에 보이지 않도록 바깥에서 자른다
  const pieces = useMemo(() => {
    const pad = (strokeWidth + 4) * unit
    return getRegionPiecesInRect(x - pad, y - pad, x + w + pad, y + w + pad)
  }, [x, y, w, unit, strokeWidth])

  // 색이 같은 지역끼리 한 도형으로 합쳐서 그린다: [안 간 곳, 1번, 2~3번, 4번 이상]
  const byLevel = useMemo(() => {
    const d = ['', '', '', '']
    for (const piece of pieces) d[visitLevel(visits[piece.code] ?? 0)] += piece.d
    return d
  }, [pieces, visits])

  return (
    <View style={{ position: 'absolute', left: col * TILE - OVERLAP, top: row * TILE - OVERLAP, width: size, height: size, backgroundColor: background }}>
      {pieces.length > 0 && (
        <Svg viewBox={`${x} ${y} ${w} ${w}`} width={size} height={size}>
          {byLevel.map((d, level) => !!d && (
            <Path key={level} d={d} fill={level === 0 ? EMPTY_REGION : shades[level - 1]} stroke={background} strokeWidth={strokeWidth * unit} strokeLinejoin="round" />
          ))}
        </Svg>
      )}
    </View>
  )
})

type TileLayerRef = {
  prepareFling: (from: MapView, velocityX: number, velocityY: number) => void
}

type LayerProps = {
  id: number
  drawnAt: MapView
  shown: boolean // 보이는 조각이 다 차기 전에는 숨겨 둔다
  onReady: (id: number) => void // 보이는 조각을 다 그렸을 때 한 번
  live: SharedValue<MapView>
  mapSize: Size
  fittedSize: Size
  visits: Record<string, number> // 지역 코드 → 다녀온 횟수
  shades: [string, string, string] // 1번, 2~3번, 4번 이상
  background: string
  strokeWidth: number
}

// 한 배율로 그린 조각 한 겹.
// 보이는 조각부터, 그 다음 둘레와 움직이는 방향의 조각을 한 프레임에 하나씩 그려서
// 한꺼번에 그리다 끊기지도, 안 그려진 곳이 흐리게 보이지도 않게 한다.
const TileLayer = forwardRef<TileLayerRef, LayerProps>(function TileLayer({ id, drawnAt, shown, onReady, live, mapSize, fittedSize, ...tileProps }, ref) {
  const drawnScale = drawnAt.scale
  const unit = REGION_VIEWBOX_SIZE.width / fittedSize.width / drawnScale
  const lastCol = Math.ceil((fittedSize.width * drawnScale) / TILE) - 1
  const lastRow = Math.ceil((fittedSize.height * drawnScale) / TILE) - 1

  const listTiles = (range: Range, ring = 0) => {
    const keys: string[] = []
    for (let r = Math.max(0, range.r0 - ring); r <= Math.min(lastRow, range.r1 + ring); r++) {
      for (let c = Math.max(0, range.c0 - ring); c <= Math.min(lastCol, range.c1 + ring); c++) keys.push(keyOf(c, r))
    }
    return keys
  }

  const range = useRef(visibleRange(drawnAt, drawnScale, mapSize, fittedSize))
  const [tiles, setTiles] = useState<string[]>([])
  const drawn = useRef(tiles)
  const ready = useRef(false)
  const flingPath = useRef<string[]>([])
  const frame = useRef<number | null>(null)

  const drawNext = () => {
    frame.current = null
    const have = new Set(drawn.current)
    const visible = listTiles(range.current)
    if (!ready.current && visible.every(k => have.has(k))) {
      ready.current = true
      onReady(id)
    }
    // 확대 중에는 더 그리지 않는다 (애니메이션이 끊기지 않게). 도착하면 아래 reaction이 이어서 그린다
    if (ready.current && Math.abs(live.value.scale / drawnScale - 1) > 0.01) return
    const wanted = [...new Set([...visible, ...flingPath.current, ...listTiles(range.current, 1)])].slice(0, MAX_TILES)
    // 숨겨 두고 준비할 때는 빨리 끝나도록 두 개씩
    const next = wanted.filter(k => !have.has(k)).slice(0, ready.current ? 1 : 2)
    if (next.length === 0) return

    let list = [...drawn.current, ...next]
    while (list.length > MAX_TILES) {
      const keep = new Set(wanted)
      const { c0, c1, r0, r1 } = range.current
      const distance = (k: string) => {
        const [c, r] = k.split('/').map(Number)
        return Math.hypot(c - (c0 + c1) / 2, r - (r0 + r1) / 2)
      }
      const farthest = list.filter(k => !keep.has(k)).sort((a, b) => distance(b) - distance(a))[0]
      if (!farthest) break
      list = list.filter(k => k !== farthest)
    }
    drawn.current = list
    setTiles(list)
    frame.current = requestAnimationFrame(drawNext)
  }
  const startDrawing = () => {
    if (frame.current === null) frame.current = requestAnimationFrame(drawNext)
  }

  useEffect(() => {
    startDrawing()
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = null
    }
  }, [])

  const handleRangeChange = useCallback((c0: number, c1: number, r0: number, r1: number) => {
    range.current = { c0, c1, r0, r1 }
    startDrawing()
  }, [])

  useAnimatedReaction(
    () => {
      // 확대 애니메이션 중이면 곧 새 배율로 다시 그리므로 쉬어간다
      if (Math.abs(live.value.scale / drawnScale - 1) > 0.01) return null
      return visibleRange(live.value, drawnScale, mapSize, fittedSize)
    },
    (now, prev) => {
      if (!now) return
      if (prev && now.c0 === prev.c0 && now.c1 === prev.c1 && now.r0 === prev.r0 && now.r1 === prev.r1) return
      runOnJS(handleRangeChange)(now.c0, now.c1, now.r0, now.r1)
    },
    [drawnScale, mapSize, fittedSize.width, fittedSize.height]
  )

  useImperativeHandle(ref, () => ({
    prepareFling: (from, velocityX, velocityY) => {
      if (Math.abs(from.scale / drawnScale - 1) > 0.01) return
      // withDecay 기본 감속(0.998/ms)으로 미끄러지는 거리는 속도의 절반
      const boundX = Math.max(0, fittedSize.width * from.scale - mapSize.width) / 2
      const boundY = Math.max(0, fittedSize.height * from.scale - mapSize.height) / 2
      const limit = (v: number, bound: number) => Math.min(bound, Math.max(-bound, v))
      const toX = limit(from.translateX + velocityX * 0.5, boundX)
      const toY = limit(from.translateY + velocityY * 0.5, boundY)
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - from.translateX, toY - from.translateY) / (TILE / 2)))
      const path: string[] = []
      for (let i = 1; i <= steps; i++) {
        path.push(...listTiles(visibleRange({
          scale: from.scale,
          translateX: from.translateX + ((toX - from.translateX) * i) / steps,
          translateY: from.translateY + ((toY - from.translateY) * i) / steps,
        }, drawnScale, mapSize, fittedSize)))
      }
      flingPath.current = [...new Set(path)]
      startDrawing()
    },
  }))

  const reveal = useSharedValue(shown ? 1 : 0)
  useEffect(() => {
    reveal.value = withTiming(shown ? 1 : 0, { duration: 120 })
  }, [shown])

  const followStyle = useAnimatedStyle(() => {
    const { scale, translateX, translateY } = live.value
    const x = (mapSize.width - fittedSize.width * scale) / 2 + translateX
    const y = (mapSize.height - fittedSize.height * scale) / 2 + translateY
    const ratio = scale / drawnScale
    // 멈췄을 때만 픽셀 경계에 맞춘다 (선이 번지지 않게). 확대 중에 맞추면 아래 지도와 어긋나 떨린다
    const still = Math.abs(ratio - 1) < 0.001
    // 그린 배율에 가까워질수록 서서히 보이고, 멀어지면 서서히 사라진다.
    // 완전히 0이면 미리 그려지지 않을 수 있어 아주 조금 남긴다
    const near = Math.min(1, Math.max(0, (ratio - 0.4) / 0.4))
    return {
      opacity: Math.max(0.011, near * reveal.value),
      transform: [
        { translateX: still ? Math.round(x * PIXEL) / PIXEL : x },
        { translateY: still ? Math.round(y * PIXEL) / PIXEL : y },
        { scale: ratio },
      ],
    }
  }, [drawnScale, mapSize, fittedSize.width, fittedSize.height])

  return (
    // 크기를 0으로 둬서 확대 기준점이 왼쪽 위가 되게 한다
    <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }, followStyle]}>
      {tiles.map(k => {
        const [col, row] = k.split('/').map(Number)
        return <MapTile key={k} col={col} row={row} unit={unit} {...tileProps} />
      })}
    </Reanimated.View>
  )
})

export type MapTilesRef = {
  // 확대하기 전에 도착할 화면을 숨긴 채로 그려 둔다. 다 되면 onReady
  prepare: (view: MapView, onReady: () => void) => void
  // 확대 애니메이션이 끝나 배율이 확정됐을 때
  settle: (view: MapView) => void
  // 휙 밀었을 때: 지나갈 길과 멈출 자리의 조각을 미리 그린다 (속도 pt/s)
  prepareFling: (from: MapView, velocityX: number, velocityY: number) => void
}

type Props = Omit<LayerProps, 'id' | 'drawnAt' | 'shown' | 'onReady' | 'strokeWidth'> & {
  borderWidth: number // 1배일 때 경계선 굵기(pt). 배율만큼 굵게 그린다
  onSettled: (view: MapView) => void // 확정된 배율로 다 그렸을 때
}

// 확대한 지도를 화면 해상도의 작은 조각으로 나눠 그린다.
// 배율이 바뀔 때 도착할 배율의 겹을 미리 그려 두고, 도착하면 이전 겹을 치운다 (깜빡임 방지).
const MapTiles = forwardRef<MapTilesRef, Props>(function MapTiles({ borderWidth, onSettled, ...layerProps }, ref) {
  type Layer = { id: number; view: MapView; ready: boolean }
  const [layers, setLayers] = useState<Layer[]>([])
  const current = useRef<Layer[]>([])
  const arrived = useRef(true) // 마지막 겹의 배율에 도착했는지
  const whenReady = useRef<(() => void) | null>(null)
  const nextId = useRef(1)
  const layerRef = useRef<TileLayerRef>(null)

  const update = (list: Layer[]) => {
    current.current = list
    setLayers(list)
  }
  const latest = () => current.current[current.current.length - 1]
  const isLatestScale = (scale: number) => {
    const last = latest()
    return !!last && Math.abs(last.view.scale - scale) < 0.001
  }
  const startLayer = (view: MapView) =>
    update([...current.current.filter(l => l.ready).slice(-1), { id: nextId.current++, view, ready: false }])

  // 도착했고 다 그려졌으면 이전 겹을 치운다
  const finish = () => {
    const last = latest()
    if (!last?.ready || !arrived.current) return
    if (current.current.length > 1) update([last])
    onSettled(last.view)
  }

  const handleReady = (id: number) => {
    if (latest()?.id !== id) return
    update(current.current.map(l => (l.id === id ? { ...l, ready: true } : l)))
    const callback = whenReady.current
    whenReady.current = null
    callback?.()
    finish()
  }

  useImperativeHandle(ref, () => ({
    prepare: (view, onReady) => {
      arrived.current = false
      whenReady.current = null
      if (view.scale <= 1.01) return onReady()
      if (!isLatestScale(view.scale)) startLayer(view)
      if (latest().ready) onReady()
      else whenReady.current = onReady
    },
    settle: view => {
      arrived.current = true
      if (view.scale <= 1.01) {
        whenReady.current = null
        update([])
        onSettled(view)
        return
      }
      if (!isLatestScale(view.scale)) startLayer(view)
      finish()
    },
    prepareFling: (from, velocityX, velocityY) => layerRef.current?.prepareFling(from, velocityX, velocityY),
  }))

  return (
    <>
      {/* 더 크게 그린 겹을 위에: 축소할 때 선명한 겹이 서서히 사라지며 아래 겹이 드러난다 */}
      {[...layers].sort((a, b) => a.view.scale - b.view.scale).map(layer => (
        <TileLayer
          key={layer.id}
          ref={layer.id === layers[layers.length - 1].id ? layerRef : undefined}
          id={layer.id}
          drawnAt={layer.view}
          shown={layer.ready}
          onReady={handleReady}
          {...layerProps}
          strokeWidth={borderWidth * layer.view.scale}
        />
      ))}
    </>
  )
})

export default MapTiles
