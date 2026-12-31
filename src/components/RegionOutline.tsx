import React from 'react'
import { PixelRatio } from 'react-native'
import Reanimated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { REGION_VIEWBOX_SIZE, getRegionBBox, type Region } from '../data/regions'
import type { MapView } from './MapTiles'

const AnimatedPath = Reanimated.createAnimatedComponent(Path)
const PIXEL = PixelRatio.get()

type Size = { width: number; height: number }

// 선택한 지역의 테두리만 지도 위에 따로 그린다.
// 확대가 끝났을 때 선명하도록 도착할 배율(drawnScale) 크기로 그려 두고,
// 확대되는 동안에도 화면에 보이는 굵기는 그대로 유지한다 (지도와 같이 늘어나 두꺼워지지 않게).
export default function RegionOutline({ region, drawnScale, live, mapSize, fittedSize, color, strokeWidth }: {
  region: Region
  drawnScale: number
  live: SharedValue<MapView>
  mapSize: Size
  fittedSize: Size
  color: string
  strokeWidth: number // 화면에 보일 굵기(pt)
}) {
  const bbox = getRegionBBox(region.code)
  const unit = REGION_VIEWBOX_SIZE.width / fittedSize.width / drawnScale // 1pt = viewBox 몇
  const pad = (strokeWidth * drawnScale + 2) * unit // 축소 상태에서 굵게 그려도 잘리지 않게
  const x = (bbox?.minX ?? 0) - pad
  const y = (bbox?.minY ?? 0) - pad
  const w = (bbox?.maxX ?? 0) + pad - x
  const h = (bbox?.maxY ?? 0) + pad - y

  const followStyle = useAnimatedStyle(() => {
    const { scale, translateX, translateY } = live.value
    const left = (mapSize.width - fittedSize.width * scale) / 2 + translateX
    const top = (mapSize.height - fittedSize.height * scale) / 2 + translateY
    // MapTiles와 같은 방식으로 맞춰야 지도와 어긋나지 않는다 (멈췄을 때만 픽셀 경계에)
    const still = Math.abs(scale / drawnScale - 1) < 0.001
    return {
      transform: [
        { translateX: still ? Math.round(left * PIXEL) / PIXEL : left },
        { translateY: still ? Math.round(top * PIXEL) / PIXEL : top },
        { scale: scale / drawnScale },
      ],
    }
  }, [drawnScale, mapSize, fittedSize.width, fittedSize.height])

  const strokeProps = useAnimatedProps(() => {
    return { strokeWidth: strokeWidth * (drawnScale / live.value.scale) * unit }
  }, [drawnScale, unit, strokeWidth])

  if (!bbox) return null
  return (
    // 크기를 0으로 둬서 확대 기준점이 왼쪽 위가 되게 한다
    <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }, followStyle]}>
      <Svg viewBox={`${x} ${y} ${w} ${h}`} width={w / unit} height={h / unit} style={{ position: 'absolute', left: x / unit, top: y / unit }}>
        <AnimatedPath d={region.d} fill="none" stroke={color} strokeLinejoin="round" animatedProps={strokeProps} />
      </Svg>
    </Reanimated.View>
  )
}
