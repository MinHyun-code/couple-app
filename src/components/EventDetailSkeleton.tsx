import React, { useEffect } from 'react'
import { View, StyleSheet, Dimensions, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated'
import { useThemeStore } from '../store'
import { THEMES } from '../theme'

// 테마 색의 연한 블록이 숨 쉬듯 은은해졌다 진해진다. delay를 조금씩 다르게 주면 물결처럼 번진다
export function SkeletonBlock({ style, delay = 0 }: { style?: StyleProp<ViewStyle>; delay?: number }) {
  const { soft } = THEMES[useThemeStore(s => s.themeKey)]
  const opacity = useSharedValue(0.35)
  useEffect(() => {
    opacity.value = withDelay(delay, withRepeat(withTiming(0.85, { duration: 900, easing: Easing.inOut(Easing.ease) }), -1, true))
    return () => cancelAnimation(opacity)
  }, [opacity, delay])
  const breathe = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View style={[styles.block, style, { backgroundColor: soft }, breathe]} />
}

// 일정 상세를 불러오는 동안 보여주는 자리 표시 (EventDetail과 같은 배치: 제목 → 메모 → 태그 → 사진)
export default function EventDetailSkeleton() {
  return (
    <View style={styles.wrap} accessible accessibilityLabel="일정을 불러오는 중">
      <SkeletonBlock style={styles.title} />
      <View style={styles.memo}>
        <SkeletonBlock delay={90} style={styles.line} />
        <SkeletonBlock delay={180} style={[styles.line, { width: '85%' }]} />
        <SkeletonBlock delay={270} style={[styles.line, { width: '55%' }]} />
      </View>
      <View style={styles.tags}>
        <SkeletonBlock delay={360} style={[styles.tag, { width: 110 }]} />
        <SkeletonBlock delay={450} style={[styles.tag, { width: 84 }]} />
      </View>
      <SkeletonBlock delay={540} style={styles.photo} />
    </View>
  )
}

const PAD = 22 // EventDetail의 CONTENT_PAD와 같은 값
const styles = StyleSheet.create({
  block: { borderRadius: 8 },
  wrap: { paddingHorizontal: PAD, paddingTop: 12, gap: 18 },
  title: { width: '60%', height: 22 },
  memo: { gap: 10 },
  line: { width: '100%', height: 14 },
  tags: { flexDirection: 'row', gap: 8 },
  tag: { height: 30, borderRadius: 16 },
  photo: { height: Math.round((Dimensions.get('window').width - PAD * 2) * 0.9), borderRadius: 18, marginTop: 4 },
})
