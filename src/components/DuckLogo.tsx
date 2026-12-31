import { Image, View } from 'react-native'
import { EGG, LETTERS } from './LaunchScreen'

// 로딩 화면의 "오리.log" 글자를 멈춘 모습 그대로 모은 로고
const LEFT = 70.51
const TOP = 312.45
const WIDTH = 255.24
const HEIGHT = 84.63

export default function DuckLogo({ width }: { width: number }) {
  const k = width / WIDTH
  return (
    <View style={{ width, height: HEIGHT * k }} accessible accessibilityRole="image" accessibilityLabel="오리로그">
      {[...LETTERS, EGG].map(({ source, box: [left, top, w, h] }, i) => (
        <Image
          key={i}
          source={source}
          style={{ position: 'absolute', left: (left - LEFT) * k, top: (top - TOP) * k, width: w * k, height: h * k }}
        />
      ))}
    </View>
  )
}
