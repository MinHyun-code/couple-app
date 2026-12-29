import React, { useEffect } from 'react'
import { View, StyleSheet, Dimensions, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'

// 은은하게 깜빡이는 회색 블록
export function SkeletonBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  const opacity = useSharedValue(1)
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.45, { duration: 750 }), -1, true)
    return () => cancelAnimation(opacity)
  }, [opacity])
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View style={[styles.block, style, pulse]} />
}

// 일정 상세를 불러오는 동안 보여주는 자리 표시 (EventDetail과 같은 배치: 제목 → 메모 → 태그 → 사진)
export default function EventDetailSkeleton() {
  return (
    <View style={styles.wrap} accessible accessibilityLabel="일정을 불러오는 중">
      <SkeletonBlock style={styles.title} />
      <View style={styles.memo}>
        <SkeletonBlock style={styles.line} />
        <SkeletonBlock style={[styles.line, { width: '85%' }]} />
        <SkeletonBlock style={[styles.line, { width: '55%' }]} />
      </View>
      <View style={styles.tags}>
        <SkeletonBlock style={[styles.tag, { width: 110 }]} />
        <SkeletonBlock style={[styles.tag, { width: 84 }]} />
      </View>
      <SkeletonBlock style={styles.photo} />
    </View>
  )
}

const PAD = 22 // EventDetail의 CONTENT_PAD와 같은 값
const styles = StyleSheet.create({
  block: { backgroundColor: '#EEEEEE', borderRadius: 8 },
  wrap: { paddingHorizontal: PAD, paddingTop: 12, gap: 18 },
  title: { width: '60%', height: 22 },
  memo: { gap: 10 },
  line: { width: '100%', height: 14 },
  tags: { flexDirection: 'row', gap: 8 },
  tag: { height: 30, borderRadius: 16 },
  photo: { height: Math.round((Dimensions.get('window').width - PAD * 2) * 0.9), borderRadius: 18, marginTop: 4 },
})
