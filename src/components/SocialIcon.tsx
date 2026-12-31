import React from 'react'
import Svg, { Path } from 'react-native-svg'
import type { SocialProvider } from '../lib/socialAuth'

// 로그인 버튼에 넣는 로고. Apple은 공식 버튼에 로고가 들어 있어서 따로 그리지 않는다
export default function SocialIcon({ provider, color }: { provider: SocialProvider; color: string }) {
  if (provider === 'kakao') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path fill={color} d="M12 3C6.5 3 2 6.5 2 10.8c0 2.8 1.9 5.2 4.7 6.6l-1 3.6c-.1.4.3.7.6.5l4.3-2.8c.5 0 .9.1 1.4.1 5.5 0 10-3.5 10-8S17.5 3 12 3z" />
      </Svg>
    )
  }
  if (provider === 'custom:naver') {
    return (
      <Svg width={16} height={16} viewBox="0 0 24 24">
        <Path fill={color} d="M16.273 12.845 7.376 0H0v24h7.726V11.156L16.624 24H24V0h-7.727v12.845z" />
      </Svg>
    )
  }
  if (provider === 'google') {
    return (
      <Svg width={18} height={18} viewBox="0 0 48 48">
        <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </Svg>
    )
  }
  return null
}
