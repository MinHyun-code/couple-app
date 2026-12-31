import React, { useEffect, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Keyboard } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import BottomSheet, { SheetHeader } from './BottomSheet'
import ToolChip from './ToolChip'
import ReelsSheet from './ReelsSheet'
import { DATE_CATEGORIES } from '../lib/dateIdeas'
import { useThemeStore } from '../store'
import { COLORS, FONTS, THEMES } from '../theme'
import type { DateCategory, DateIdea, InstagramLink } from '../types'

export type IdeaForm = {
  title: string
  description: string | null
  category: DateCategory
  location: string | null
  instagram_links: InstagramLink[]
}

// 버킷리스트 적기 / 고치기. 저장에 성공하면 true를 돌려받고 적던 내용을 비운다
export default function IdeaSheet({ visible, idea, onClose, onSave }: {
  visible: boolean
  idea: DateIdea | null // 있으면 수정
  onClose: () => void
  onSave: (form: IdeaForm) => Promise<boolean>
}) {
  const { color, soft, deep } = THEMES[useThemeStore(s => s.themeKey)]
  const [title, setTitle] = useState('')
  const [memo, setMemo] = useState('')
  const [category, setCategory] = useState<DateCategory>('restaurant')
  const [location, setLocation] = useState('')
  const [links, setLinks] = useState<InstagramLink[]>([])
  const [reelsVisible, setReelsVisible] = useState(false)
  const [saving, setSaving] = useState(false)

  const fill = (from: DateIdea | null) => {
    setTitle(from?.title ?? '')
    setMemo(from?.description ?? '')
    setCategory(from?.category ?? 'restaurant')
    setLocation(from?.location ?? '')
    setLinks(from?.instagram_links ?? [])
  }
  // 새로 적던 내용은 창을 닫아도 남겨두고, 수정하던 항목이 바뀔 때만 다시 채운다
  useEffect(() => { fill(idea) }, [idea?.id])

  const save = async () => {
    if (!title.trim() || saving) return
    setSaving(true)
    const ok = await onSave({
      title: title.trim(),
      description: memo.trim() || null,
      category,
      location: location.trim() || null,
      instagram_links: links,
    })
    setSaving(false)
    if (ok) fill(null)
  }

  return (
    <BottomSheet visible={visible} withKeyboard onClose={onClose}>
      <SheetHeader title={idea ? '버킷리스트 수정' : '새 버킷리스트'} action="저장" color={deep} disabled={!title.trim()} busy={saving} onAction={save} />
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextInput
          style={styles.title}
          value={title}
          onChangeText={setTitle}
          placeholder="같이 하고 싶은 일을 적어보세요"
          placeholderTextColor="#A8979F"
          selectionColor={color}
          autoFocus
        />
        <TextInput
          style={styles.memo}
          value={memo}
          onChangeText={setMemo}
          placeholder="내용 (선택)"
          placeholderTextColor="#A8979F"
          selectionColor={color}
          multiline
          textAlignVertical="top"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.cats} contentContainerStyle={styles.catsContent}>
          {DATE_CATEGORIES.map(c => (
            <TouchableOpacity key={c.key} style={[styles.cat, category === c.key && styles.catOn]} onPress={() => setCategory(c.key)}>
              <Text style={[styles.catText, category === c.key && styles.catTextOn]}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <View style={styles.tools}>
          <View style={[styles.place, !!location && { backgroundColor: soft }]}>
            <Ionicons name={location ? 'location' : 'location-outline'} size={17} color={location ? deep : COLORS.body} />
            <TextInput
              style={[styles.placeInput, !!location && { color: deep }]}
              value={location}
              onChangeText={setLocation}
              placeholder="장소"
              placeholderTextColor={COLORS.body}
              selectionColor={color}
              returnKeyType="done"
            />
          </View>
          <ToolChip
            icon="play" label={links.length > 0 ? `영상 ${links.length}개` : '영상'} active={links.length > 0}
            soft={soft} deep={deep}
            onPress={() => { Keyboard.dismiss(); setReelsVisible(true) }}
          />
        </View>
      </ScrollView>
      <ReelsSheet
        visible={reelsVisible}
        links={links}
        onClose={() => setReelsVisible(false)}
        onAdd={(url, note) => setLinks(prev => [...prev, { url, liked: false, memo: note }])}
        onDelete={url => setLinks(prev => prev.filter(l => l.url !== url))}
      />
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  title: { fontFamily: FONTS.bold, fontSize: 21, color: COLORS.ink, paddingVertical: 4, paddingHorizontal: 0 },
  memo: {
    fontFamily: FONTS.medium, fontSize: 16, lineHeight: 24, color: COLORS.body,
    minHeight: 56, maxHeight: 140, paddingHorizontal: 0, paddingTop: 6, paddingBottom: 6,
  },
  cats: { marginHorizontal: -20, marginTop: 10, flexGrow: 0 },
  catsContent: { paddingHorizontal: 20, gap: 6 },
  cat: { height: 34, justifyContent: 'center', borderRadius: 17, borderWidth: 1, borderColor: '#E6D8DE', paddingHorizontal: 13 },
  catOn: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  catText: { fontFamily: FONTS.semi, fontSize: 14, color: COLORS.body },
  catTextOn: { color: '#fff' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, marginBottom: 6 },
  place: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, borderRadius: 11, paddingHorizontal: 11, backgroundColor: COLORS.field },
  placeInput: { flex: 1, minWidth: 0, height: 36, paddingVertical: 0, paddingHorizontal: 0, fontFamily: FONTS.semi, fontSize: 14, color: COLORS.body },
})
