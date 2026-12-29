import React from 'react'
import { View } from 'react-native'
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg'
import { THEMES } from '../theme'
import { useCoupleStore, useThemeStore } from '../store'

const INK = '#4A3A44'

// 프로필 사진이 없을 때 보여주는 기본 이미지 (테마 색을 따라감)
// 초대한 사람(user1)은 곰, 초대받은 사람(user2)은 토끼 → 두 사람 화면에서 같은 캐릭터로 보인다
export default function DefaultAvatar({ userId, size }: { userId?: string | null; size: number }) {
  const { color } = THEMES[useThemeStore(s => s.themeKey)]
  const isBunny = useCoupleStore(s => !!userId && s.couple?.user2_id === userId && s.couple?.user1_id !== userId)

  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: '#fff' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Rect width={100} height={100} fill={color} fillOpacity={0.3} />
        {/* 몸 (테마 색 옷) */}
        <Path d="M18 104 C18 84 32 76 50 76 C68 76 82 84 82 104 Z" fill={color} />
        {/* 귀 */}
        {isBunny ? (
          <G>
            <Ellipse cx={37} cy={25} rx={8.5} ry={19} fill="#fff" transform="rotate(-9 37 25)" />
            <Ellipse cx={63} cy={25} rx={8.5} ry={19} fill="#fff" transform="rotate(9 63 25)" />
            <Ellipse cx={37} cy={26} rx={4} ry={13} fill={color} fillOpacity={0.55} transform="rotate(-9 37 26)" />
            <Ellipse cx={63} cy={26} rx={4} ry={13} fill={color} fillOpacity={0.55} transform="rotate(9 63 26)" />
          </G>
        ) : (
          <G>
            <Circle cx={27} cy={33} r={11} fill="#fff" />
            <Circle cx={73} cy={33} r={11} fill="#fff" />
            <Circle cx={27} cy={33} r={5.5} fill={color} fillOpacity={0.55} />
            <Circle cx={73} cy={33} r={5.5} fill={color} fillOpacity={0.55} />
          </G>
        )}
        {/* 얼굴 */}
        <Ellipse cx={50} cy={55} rx={31} ry={27} fill="#fff" />
        <Circle cx={38} cy={53} r={3.4} fill={INK} />
        <Circle cx={62} cy={53} r={3.4} fill={INK} />
        <Ellipse cx={30} cy={62} rx={5} ry={3.4} fill={color} fillOpacity={0.45} />
        <Ellipse cx={70} cy={62} rx={5} ry={3.4} fill={color} fillOpacity={0.45} />
        <Ellipse cx={50} cy={59} rx={3.4} ry={2.5} fill={INK} />
        <Path d="M44 64 Q47 68 50 64 Q53 68 56 64" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {/* 옷 가운데 하트 */}
        <Path d="M50 97 C44 92.5 42.5 90 44 87.5 C45.5 85.2 48.8 85.6 50 88.2 C51.2 85.6 54.5 85.2 56 87.5 C57.5 90 56 92.5 50 97 Z" fill="#fff" />
      </Svg>
    </View>
  )
}
