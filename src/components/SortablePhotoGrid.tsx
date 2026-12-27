import React, { useEffect } from 'react'
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { FONT_HEADING } from '../theme'

// 사진 정렬 그리드: 첫 칸은 "사진 추가" 칸(고정), 나머지 사진은 길게 눌러 끌어서 순서 변경
// 칸 위치는 UI 스레드(Reanimated)에서 계산해서 끄는 동안 다른 사진들이 부드럽게 자리를 비켜줌

export type SortablePhoto = {
  key: string
  uri: string
  onPress?: () => void
  onRemove: () => void
  onReady?: () => void
}

const COLS = 4
const GAP = 8
const SPRING = { damping: 20, stiffness: 260, mass: 0.7 }

// slot(사진 순서) → 화면 좌표. 0번 칸은 추가 버튼이라 사진은 1번 칸부터
const slotToXY = (slot: number, size: number) => {
  'worklet'
  const cell = slot + 1
  return { x: (cell % COLS) * (size + GAP), y: Math.floor(cell / COLS) * (size + GAP) }
}

type Props = {
  width: number
  photos: SortablePhoto[]
  primary: string
  addDisabled?: boolean
  onAdd: () => void
  onReorder: (keys: string[]) => void
  onDragStateChange?: (dragging: boolean) => void
}

export default function SortablePhotoGrid({ width, photos, primary, addDisabled, onAdd, onReorder, onDragStateChange }: Props) {
  const size = (width - GAP * (COLS - 1)) / COLS
  const rows = Math.ceil((photos.length + 1) / COLS)
  const height = rows * size + (rows - 1) * GAP

  const keysSig = photos.map(p => p.key).join('|')
  const positions = useSharedValue<Record<string, number>>(
    Object.fromEntries(photos.map((p, i) => [p.key, i]))
  )
  // 사진 추가/삭제/외부 순서 변경 시 위치표 다시 맞춤
  useEffect(() => {
    positions.value = Object.fromEntries(photos.map((p, i) => [p.key, i]))
  }, [keysSig])

  return (
    <View style={{ height }}>
      <TouchableOpacity
        style={[styles.addTile, { width: size, height: size }]}
        onPress={onAdd}
        disabled={addDisabled}
        activeOpacity={0.6}
      >
        <Ionicons name="camera-outline" size={24} color="#999" />
        <Text style={[styles.addCount, photos.length > 0 && { color: primary }]}>{photos.length}</Text>
      </TouchableOpacity>
      {photos.map(photo => (
        <SortableTile
          key={photo.key}
          photo={photo}
          size={size}
          count={photos.length}
          positions={positions}
          primary={primary}
          onReorder={onReorder}
          onDragStateChange={onDragStateChange}
        />
      ))}
    </View>
  )
}

function SortableTile({ photo, size, count, positions, primary, onReorder, onDragStateChange }: {
  photo: SortablePhoto
  size: number
  count: number
  positions: SharedValue<Record<string, number>>
  primary: string
  onReorder: (keys: string[]) => void
  onDragStateChange?: (dragging: boolean) => void
}) {
  const key = photo.key
  const initial = slotToXY(positions.value[key] ?? 0, size)
  const tx = useSharedValue(initial.x)
  const ty = useSharedValue(initial.y)
  const startX = useSharedValue(0)
  const startY = useSharedValue(0)
  const active = useSharedValue(false)
  const lift = useSharedValue(0)
  const [isFirst, setIsFirst] = React.useState((positions.value[key] ?? 0) === 0)

  // 내 칸 번호가 바뀌면 (다른 사진이 끌려와서) 새 자리로 이동
  useAnimatedReaction(
    () => positions.value[key],
    (slot, prev) => {
      if (slot === undefined) return
      if (slot !== prev) runOnJS(setIsFirst)(slot === 0)
      if (active.value) return
      const p = slotToXY(slot, size)
      tx.value = withSpring(p.x, SPRING)
      ty.value = withSpring(p.y, SPRING)
    },
    [size],
  )

  const finishDrag = () => {
    'worklet'
    const slot = positions.value[key] ?? 0
    const p = slotToXY(slot, size)
    tx.value = withSpring(p.x, SPRING)
    ty.value = withSpring(p.y, SPRING)
    lift.value = withTiming(0, { duration: 150 })
    active.value = false
    const ordered = Object.keys(positions.value).sort((a, b) => positions.value[a] - positions.value[b])
    runOnJS(onReorder)(ordered)
    if (onDragStateChange) runOnJS(onDragStateChange)(false)
  }

  const pan = Gesture.Pan()
    .activateAfterLongPress(250)
    .onStart(() => {
      active.value = true
      startX.value = tx.value
      startY.value = ty.value
      lift.value = withTiming(1, { duration: 150 })
      if (onDragStateChange) runOnJS(onDragStateChange)(true)
    })
    .onUpdate(e => {
      tx.value = startX.value + e.translationX
      ty.value = startY.value + e.translationY

      // 손가락 위치의 칸 계산 (0번 칸=추가 버튼은 건너뜀)
      const col = Math.min(Math.max(Math.round(tx.value / (size + GAP)), 0), COLS - 1)
      const row = Math.max(Math.round(ty.value / (size + GAP)), 0)
      const target = Math.min(Math.max(row * COLS + col - 1, 0), count - 1)
      const from = positions.value[key]
      if (from === undefined || target === from) return

      const next: Record<string, number> = {}
      for (const k in positions.value) {
        const p = positions.value[k]
        if (k === key) next[k] = target
        else if (from < target && p > from && p <= target) next[k] = p - 1
        else if (from > target && p >= target && p < from) next[k] = p + 1
        else next[k] = p
      }
      positions.value = next
    })
    .onEnd(() => finishDrag())
    .onFinalize((_e, success) => { if (!success && active.value) finishDrag() })

  const animatedStyle = useAnimatedStyle(() => ({
    zIndex: active.value ? 10 : 1,
    shadowOpacity: lift.value * 0.25,
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: 1 + lift.value * 0.08 },
    ],
  }))

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.tile, { width: size, height: size }, animatedStyle]}>
        <TouchableOpacity activeOpacity={0.8} onPress={photo.onPress} disabled={!photo.onPress}>
          <Image
            source={{ uri: photo.uri }}
            style={[styles.image, { width: size, height: size }]}
            contentFit="cover"
            cachePolicy="memory-disk"
            onLoadEnd={photo.onReady}
            onError={photo.onReady}
          />
        </TouchableOpacity>
        {isFirst && count > 1 && (
          <View style={[styles.coverBadge, { backgroundColor: primary }]}>
            <Text style={styles.coverText}>대표</Text>
          </View>
        )}
        <TouchableOpacity style={styles.remove} onPress={photo.onRemove} hitSlop={8}>
          <Ionicons name="close" size={13} color="#fff" />
        </TouchableOpacity>
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  addTile: {
    position: 'absolute', left: 0, top: 0, borderRadius: 12,
    borderWidth: 1, borderColor: '#E6E6E6', backgroundColor: '#FAFAFA',
    alignItems: 'center', justifyContent: 'center', gap: 2,
  },
  addCount: { fontFamily: FONT_HEADING, fontSize: 12, color: '#aaa' },
  tile: {
    position: 'absolute', left: 0, top: 0, borderRadius: 12,
    shadowColor: '#000', shadowRadius: 10, shadowOffset: { width: 0, height: 6 },
  },
  image: { borderRadius: 12, backgroundColor: '#f2f2f2' },
  coverBadge: {
    position: 'absolute', left: 6, bottom: 6,
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8,
  },
  coverText: { fontFamily: FONT_HEADING, fontSize: 11, color: '#fff' },
  remove: {
    position: 'absolute', top: 5, right: 5, width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center',
  },
})
