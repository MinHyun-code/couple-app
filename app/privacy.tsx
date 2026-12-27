import React from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform, StatusBar, Linking } from 'react-native'
import { useRouter } from 'expo-router'
import { useThemeStore } from '../src/store'
import { FONT_HEADING, THEMES } from '../src/theme'
import { PRIVACY_CONTACT_EMAIL, PRIVACY_INTRO, PRIVACY_SECTIONS } from '../src/lib/privacyPolicy'

const TOP_PAD = Platform.OS === 'ios' ? 56 : (StatusBar.currentHeight ?? 0) + 12

// 개인정보처리방침 (로그인 화면·프로필 탭에서 진입)
export default function PrivacyScreen() {
  const router = useRouter()
  const primary = THEMES[useThemeStore(s => s.themeKey)].color

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: TOP_PAD }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>개인정보처리방침</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.intro}>{PRIVACY_INTRO}</Text>
        {PRIVACY_SECTIONS.map(sec => (
          <View key={sec.title} style={styles.section}>
            <Text style={styles.title}>{sec.title}</Text>
            {sec.body.map((line, i) => (
              <Text key={i} style={styles.line}>{line}</Text>
            ))}
          </View>
        ))}
        <TouchableOpacity onPress={() => Linking.openURL(`mailto:${PRIVACY_CONTACT_EMAIL}`)} style={styles.mailBtn}>
          <Text style={[styles.mailText, { color: primary }]}>문의 메일 보내기</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 14,
    borderBottomWidth: 1, borderColor: '#f0f0f0',
  },
  backBtn: { padding: 4, minWidth: 40 },
  backIcon: { fontSize: 32, color: '#333', lineHeight: 36 },
  headerTitle: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#222' },
  body: { padding: 24, gap: 22, paddingBottom: 56 },
  intro: { fontSize: 14, color: '#666', lineHeight: 22 },
  section: { gap: 8 },
  title: { fontFamily: FONT_HEADING, fontSize: 16, fontWeight: '700', color: '#333' },
  line: { fontSize: 14, color: '#666', lineHeight: 22 },
  mailBtn: { alignSelf: 'center', paddingVertical: 12 },
  mailText: { fontFamily: FONT_HEADING, fontSize: 15, fontWeight: '700' },
})
