import React, { useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { Ionicons } from '@expo/vector-icons'
import BottomSheet, { SheetHeader } from './BottomSheet'
import { parseLink } from '../lib/dateIdeas'
import { parseYoutube } from '../lib/youtube'
import { COLORS, FONTS, THEMES } from '../theme'
import { useThemeStore } from '../store'
import type { InstagramLink } from '../types'

// 영상(인스타그램 릴스, 유튜브) 담기 + 담아둔 영상 정리
export default function ReelsSheet({ visible, links, onClose, onAdd, onDelete, onOpen }: {
  visible: boolean
  links: InstagramLink[]
  onClose: () => void
  onAdd: (url: string, memo: string | null) => void
  onDelete: (url: string) => void
  onOpen?: (index: number) => void // 있으면 목록을 눌러 영상을 볼 수 있다
}) {
  const { color, soft, deep } = THEMES[useThemeStore(s => s.themeKey)]
  const [url, setUrl] = useState('')
  const [memo, setMemo] = useState('')

  const paste = async () => {
    const text = await Clipboard.getStringAsync().catch(() => '')
    const link = parseLink(text)
    if (link) setUrl(link)
    else Alert.alert('복사한 링크가 없어요', '인스타그램이나 유튜브에서 영상 링크를 복사한 다음 다시 눌러주세요.')
  }

  const add = () => {
    const link = parseLink(url)
    if (!link) { Alert.alert('링크를 확인해주세요', '인스타그램 릴스나 유튜브 영상 링크를 넣어주세요.'); return }
    if (links.some(l => l.url === link)) { Alert.alert('이미 담아둔 영상이에요'); return }
    onAdd(link, memo.trim() || null)
    setUrl('')
    setMemo('')
  }

  const confirmDelete = (link: InstagramLink) =>
    Alert.alert('이 영상을 뺄까요?', '담아둔 목록에서만 빠져요.', [
      { text: '취소', style: 'cancel' },
      { text: '빼기', style: 'destructive', onPress: () => onDelete(link.url) },
    ])

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <SheetHeader title="같이 볼 영상" action="담기" color={deep} disabled={!url.trim()} onAction={add} />
      <View style={styles.field}>
        <TextInput
          style={styles.input}
          value={url}
          onChangeText={setUrl}
          placeholder="릴스나 유튜브 링크"
          placeholderTextColor={COLORS.sub}
          selectionColor={color}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <TouchableOpacity style={styles.paste} onPress={paste}>
          <Text style={[styles.pasteText, { color: deep }]}>붙여넣기</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.field}>
        <TextInput
          style={styles.input}
          value={memo}
          onChangeText={setMemo}
          placeholder="한마디 남기기 (선택)"
          placeholderTextColor={COLORS.sub}
          selectionColor={color}
          returnKeyType="done"
        />
      </View>

      {links.length > 0 && (
        <>
          <Text style={styles.count}>담아둔 영상 {links.length}개</Text>
          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {links.map((link, i) => (
              <View key={link.url} style={[styles.row, i > 0 && styles.line]}>
                <TouchableOpacity style={styles.rowMain} onPress={() => onOpen?.(i)} disabled={!onOpen}>
                  <View style={[styles.play, { backgroundColor: soft }]}>
                    <Ionicons name={parseYoutube(link.url) ? 'logo-youtube' : 'play'} size={17} color={deep} />
                  </View>
                  <Text style={styles.memo} numberOfLines={1}>{link.memo || `영상 ${i + 1}`}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => confirmDelete(link)} hitSlop={12} accessibilityLabel="영상 빼기">
                  <Ionicons name="close" size={20} color={COLORS.sub} />
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </>
      )}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: 14, backgroundColor: COLORS.field, paddingLeft: 16, paddingRight: 8, marginBottom: 8 },
  input: { flex: 1, minWidth: 0, height: 52, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.ink },
  paste: { height: 36, justifyContent: 'center', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12 },
  pasteText: { fontFamily: FONTS.bold, fontSize: 14 },
  count: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.sub, marginTop: 8 },
  list: { flexGrow: 0, maxHeight: 280 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 66, paddingRight: 6 },
  line: { borderTopWidth: 1, borderTopColor: COLORS.line },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 13 },
  play: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  memo: { flex: 1, fontFamily: FONTS.semi, fontSize: 16, color: COLORS.ink },
})
