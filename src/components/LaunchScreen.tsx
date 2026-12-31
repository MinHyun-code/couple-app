import { useCallback, useEffect, useRef, useState } from 'react'
import { ImageSourcePropType, Pressable, StyleSheet, View } from 'react-native'
import { Image } from 'expo-image'
import * as SplashScreen from 'expo-splash-screen'
import Animated, {
  Easing, SharedValue, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated'

// 앱을 켤 때 나오는 로딩 화면.
// 아이폰이 먼저 띄우는 멈춘 화면(app.json 의 expo-splash-screen)과 크기·자리가 똑같아서
// 이어서 움직이는 것처럼 보인다. 아래 숫자는 모두 가로 400 짜리 판 기준 위치다.
const BOX = 400
const DUCK_HEIGHT = 331
const LENGTH = 1.15 // 초
export const LAUNCH_BG = '#FFF4F2'

type Box = [left: number, top: number, width: number, height: number]
export const LETTERS: { source: ImageSourcePropType; box: Box }[] = [
  { source: require('../assets/launch/logo-o.png'), box: [70.51, 312.45, 71.09, 84.63] },
  { source: require('../assets/launch/logo-ri.png'), box: [134.28, 312.45, 67.71, 84.63] },
  { source: require('../assets/launch/logo-l.png'), box: [219.01, 312.45, 24.21, 84.63] },
  { source: require('../assets/launch/logo-lo.png'), box: [235.9, 312.45, 50.9, 84.63] },
  { source: require('../assets/launch/logo-g.png'), box: [279.48, 312.45, 46.27, 84.63] },
]
export const EGG: { source: ImageSourcePropType; box: Box } = {
  source: require('../assets/launch/egg.png'), box: [198.2, 356.08, 23.81, 22.23],
}
const TAG: Box = [62.77, 418.47, 270.72, 34.02]
const HEART: Box = [176.79, 8.48, 42.68, 39.25]

const LETTER_START = 0.21
const EGG_START = 0.49
const EGG_LAND = 0.76

const place = ([left, top, width, height]: Box) => ({ position: 'absolute' as const, left, top, width, height })

// t 초가 a~b 사이 어디쯤인지 0~1 로
function part(t: number, a: number, b: number) {
  'worklet'
  return Math.max(0, Math.min(1, (t - a) / (b - a)))
}
function easeOut(x: number) {
  'worklet'
  return 1 - Math.pow(1 - x, 3)
}
// 살짝 커졌다가 제자리로
function pop(x: number) {
  'worklet'
  if (x <= 0) return 0
  return x >= 1 ? 1 : 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2)
}

function Letter({ time, index }: { time: SharedValue<number>; index: number }) {
  const { source, box } = LETTERS[index]
  const style = useAnimatedStyle(() => {
    const start = LETTER_START + index * 0.055
    const x = part(time.value, start, start + 0.26)
    return {
      opacity: x > 0 ? 1 : 0,
      transform: [{ translateY: (1 - easeOut(x)) * 16 }, { scale: pop(x) }],
    }
  })
  return <Animated.Image source={source} style={[place(box), { transformOrigin: '50% 80%' }, style]} />
}

export default function LaunchScreen({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const reduceMotion = useReducedMotion()
  const duck = useRef<Image>(null)
  const started = useRef(false)
  const [played, setPlayed] = useState(false)
  const time = useSharedValue(0)
  const fade = useSharedValue(1)

  const start = useCallback(() => {
    if (started.current) return
    started.current = true
    SplashScreen.hide()
    if (!reduceMotion) duck.current?.startAnimating().catch(() => {})
    time.value = withTiming(
      LENGTH,
      { duration: reduceMotion ? 0 : LENGTH * 1000, easing: Easing.linear },
      () => runOnJS(setPlayed)(true),
    )
  }, [reduceMotion])

  // 그림을 못 읽어도 멈춘 화면에 갇히지 않게
  useEffect(() => {
    const timer = setTimeout(start, 800)
    return () => clearTimeout(timer)
  }, [start])

  // 움직임과 로딩이 둘 다 끝나면 사라진다. 로딩이 더 걸리면 마지막 모습으로 기다린다
  useEffect(() => {
    if (!played || !ready) return
    fade.value = withTiming(0, { duration: 180 }, () => runOnJS(onDone)())
  }, [played, ready, onDone])

  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }))
  const heartStyle = useAnimatedStyle(() => ({
    opacity: 1 - part(time.value, 0.6, 0.9),
    transform: [{ translateY: -20 * easeOut(part(time.value, 0, 0.9)) }, { scale: pop(part(time.value, 0, 0.28)) }],
  }))
  const eggStyle = useAnimatedStyle(() => {
    const t = time.value
    let y = 0
    if (t < EGG_LAND) y = -262 * (1 - Math.pow(part(t, EGG_START, EGG_LAND), 2))
    else if (t < EGG_LAND + 0.24) { const u = part(t, EGG_LAND, EGG_LAND + 0.24); y = -32 * 4 * u * (1 - u) }
    else if (t < EGG_LAND + 0.38) { const u = part(t, EGG_LAND + 0.24, EGG_LAND + 0.38); y = -8 * 4 * u * (1 - u) }
    const press =
      (t > EGG_LAND ? 0.28 * Math.exp(-22 * (t - EGG_LAND)) : 0) +
      (t > EGG_LAND + 0.24 ? 0.16 * Math.exp(-22 * (t - EGG_LAND - 0.24)) : 0)
    return {
      opacity: part(t, EGG_START, EGG_START + 0.06),
      transform: [
        { translateY: y },
        { rotate: `${t < EGG_LAND ? (1 - part(t, EGG_START, EGG_LAND)) * -40 : 0}deg` },
        { scaleX: 1 + press },
        { scaleY: 1 - press },
      ],
    }
  })
  const tagStyle = useAnimatedStyle(() => {
    const x = easeOut(part(time.value, EGG_LAND, EGG_LAND + 0.32))
    return { opacity: x, transform: [{ translateY: (1 - x) * 9 }] }
  })

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.screen, fadeStyle]} accessibilityLabel="오리로그 여는 중">
      {/* 누르면 움직임을 건너뛴다 */}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => started.current && setPlayed(true)} />
      <View style={styles.box} pointerEvents="none">
        <Image
          ref={duck}
          source={require('../assets/launch/ducks.webp')}
          style={styles.ducks}
          autoplay={false}
          cachePolicy="memory"
          onDisplay={start}
        />
        <Animated.Image source={require('../assets/launch/heart.png')} style={[place(HEART), heartStyle]} />
        {LETTERS.map((_, i) => <Letter key={i} time={time} index={i} />)}
        <Animated.Image
          source={EGG.source}
          style={[place(EGG.box), { transformOrigin: '50% 100%' }, eggStyle]}
        />
        <Animated.Image source={require('../assets/launch/tag.png')} style={[place(TAG), tagStyle]} />
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: LAUNCH_BG, alignItems: 'center', justifyContent: 'center' },
  box: { width: BOX, height: BOX },
  ducks: { position: 'absolute', left: 0, top: 0, width: BOX, height: DUCK_HEIGHT },
})
