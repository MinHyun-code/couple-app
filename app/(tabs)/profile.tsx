import React, { useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, ActivityIndicator } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as ImagePicker from 'expo-image-picker'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import DefaultAvatar from '../../src/components/DefaultAvatar'
import { AnniversarySheet, NicknameSheet } from '../../src/components/ProfileSheets'
import { useAuthStore, useCoupleStore, useThemeStore } from '../../src/store'
import { userApi } from '../../src/lib/api'
import { daysTogether } from '../../src/lib/anniversary'
import { coupleNames } from '../../src/lib/calendarTab'
import { getUserName } from '../../src/lib/userName'
import { COLORS, FONTS, THEMES } from '../../src/theme'
import type { ThemeKey } from '../../src/theme'
import type { User } from '../../src/types'

const AVATAR = 72

function Face({ person, busy }: { person: User | null; busy?: boolean }) {
  return (
    <View style={styles.avatar}>
      {person?.avatar_url
        ? <Image source={{ uri: person.avatar_url }} style={styles.avatarImg} contentFit="cover" cachePolicy="memory-disk" />
        : <DefaultAvatar userId={person?.id} size={AVATAR} />}
      {busy && <View style={styles.avatarBusy}><ActivityIndicator color="#fff" /></View>}
    </View>
  )
}

// 프로필: 바꾸고 싶은 것(내 사진·상대 별칭·사귄 날·테마)을 바로 누르면 바뀐다
export default function ProfileScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, setUser } = useAuthStore()
  const { couple, partner } = useCoupleStore()
  const { themeKey, setTheme } = useThemeStore()
  const { deep, bg } = THEMES[themeKey]
  const [sheet, setSheet] = useState<'nickname' | 'anniversary' | null>(null)
  const [uploading, setUploading] = useState(false)

  const names = coupleNames(couple, user, partner)
  const isUser1 = couple?.user1_id === user?.id
  const partnerNickname = (isUser1 ? couple?.nickname_for_user2 : couple?.nickname_for_user1) ?? null
  const days = daysTogether(couple?.anniversary)

  const changePhoto = async () => {
    if (!user || uploading) return
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('권한 필요', '사진 접근 권한이 필요해요.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 })
    if (result.canceled || !result.assets[0]) return
    setUploading(true)
    try {
      const url = await userApi.uploadAvatar(user.id, result.assets[0].uri)
      setUser(await userApi.updateProfile(user.id, { avatar_url: url }))
    } catch (e: any) {
      Alert.alert('사진을 바꾸지 못했어요', e.message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <View style={[styles.flex1, { backgroundColor: bg }]}>
      <ScrollView contentContainerStyle={styles.content} alwaysBounceVertical={false}>
        <View style={[styles.hero, { paddingTop: insets.top }]}>
          <View style={styles.art}>
            <Image source={require('../../src/assets/app-icon.png')} style={styles.artImg} contentFit="contain" />
          </View>
          <View style={styles.people}>
            <TouchableOpacity style={styles.person} onPress={changePhoto} activeOpacity={0.8} accessibilityLabel="내 사진 바꾸기">
              <Face person={user} busy={uploading} />
              <View style={styles.camera}><Ionicons name="camera" size={14} color={COLORS.ink} /></View>
              <Text style={styles.name} numberOfLines={1}>{names.me}</Text>
            </TouchableOpacity>

            {couple && (
              <TouchableOpacity style={styles.days} onPress={() => setSheet('anniversary')} accessibilityLabel="사귄 날 바꾸기">
                {days !== null && <Text style={[styles.daysNum, { color: deep }]} numberOfLines={1} adjustsFontSizeToFit>{days}일</Text>}
                <View style={styles.since}>
                  <Text style={styles.sinceText}>
                    {couple.anniversary ? couple.anniversary.split('-').map(Number).join('. ') : '사귄 날 정하기'}
                  </Text>
                  <Ionicons name="chevron-down" size={13} color={COLORS.sub} />
                </View>
              </TouchableOpacity>
            )}

            {couple && (
              <TouchableOpacity style={styles.person} onPress={() => setSheet('nickname')} activeOpacity={0.8} accessibilityLabel={`${names.partner}, 별칭 바꾸기`}>
                <Face person={partner} />
                <Text style={styles.name} numberOfLines={1}>{names.partner}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>테마 색</Text>
          <View style={styles.themes}>
            {(Object.keys(THEMES) as ThemeKey[]).map(key => {
              const t = THEMES[key]
              const on = themeKey === key
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.ring, on && { borderColor: t.deep }]}
                  onPress={() => setTheme(key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={t.label}
                >
                  <View style={[styles.swatch, { backgroundColor: t.color }]}>
                    {on && <Ionicons name="checkmark" size={19} color="#fff" />}
                  </View>
                </TouchableOpacity>
              )
            })}
          </View>
        </View>

        <View style={styles.section}>
          {([['설정', '/settings'], ['개인정보처리방침', '/privacy']] as const).map(([label, path]) => (
            <TouchableOpacity key={path} style={styles.row} onPress={() => router.push(path as any)}>
              <Text style={styles.rowText}>{label}</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.faint} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <NicknameSheet
        visible={sheet === 'nickname'}
        value={partnerNickname}
        fallback={getUserName(partner) ?? '상대방'}
        onClose={() => setSheet(null)}
      />
      <AnniversarySheet visible={sheet === 'anniversary'} onClose={() => setSheet(null)} />
    </View>
  )
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  content: { paddingBottom: 32 },
  // 앱 아이콘 그림의 바탕색과 같아서 그림이 배경에 자연스럽게 이어진다
  hero: { backgroundColor: '#FCF3EE', borderBottomLeftRadius: 34, borderBottomRightRadius: 34, paddingBottom: 22 },
  art: { height: 170, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  artImg: { width: 285, height: 285 },
  people: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 30, paddingTop: 6 },
  person: { width: 92, alignItems: 'center' },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, overflow: 'hidden', backgroundColor: '#fff' },
  avatarImg: { width: AVATAR, height: AVATAR },
  avatarBusy: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  camera: {
    position: 'absolute', top: 48, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: COLORS.ink, shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  name: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.ink, marginTop: 8 },
  days: { flex: 1, alignItems: 'center', paddingTop: 10 },
  daysNum: { fontFamily: FONTS.extra, fontSize: 33, letterSpacing: -1 },
  since: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  sinceText: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.body },

  section: { paddingHorizontal: 22, paddingTop: 24 },
  sectionTitle: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.ink, marginBottom: 10 },
  themes: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -5 },
  ring: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  row: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: COLORS.line },
  rowText: { fontFamily: FONTS.medium, fontSize: 17, color: COLORS.ink },
})
