import React, { useRef, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert, Keyboard, ActivityIndicator } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import BottomSheet, { SheetHeader } from './BottomSheet'
import ToolChip from './ToolChip'
import { DatePickerModal } from './EventPickers'
import { calendarApi } from '../lib/api'
import { parseDay } from '../lib/calendarTab'
import { coversDay, lastDay, shortRange } from '../lib/eventDates'
import { useAuthStore, useCoupleStore } from '../store'
import { COLORS, FONTS, type TabColors } from '../theme'
import type { CalendarEvent } from '../types'

type Props = {
  date: string
  events: CalendarEvent[]
  colors: TabColors
  readOnly: boolean // 상대 캘린더는 보기만
  onClose: () => void
  onChanged: (date: string) => void
  onOpenDetail: (event: CalendarEvent) => void
}

// 간단한 창에는 안 나오는 내용(사진·지역 등)이 있는 일정
const hasMore = (e: CalendarEvent) => !!e.media?.length || !!e.region_code

// 목록 → 보기 → 고치기. 새로 적기는 event가 null
type Mode = { name: 'list' } | { name: 'view'; event: CalendarEvent } | { name: 'edit'; event: CalendarEvent | null }

// 개인 캘린더(나 / 상대)에서 날짜를 누르면 올라오는 창. 제목과 내용만 적는다
export default function PersonalDaySheet({ visible, ...props }: Props & { visible: boolean }) {
  // 적던 내용이 있을 때 바깥을 눌러도 바로 사라지지 않게 한 번 묻는다
  const dirty = useRef(false)
  const busy = useRef(false)
  const requestClose = () => {
    if (busy.current) return
    confirmDiscard(dirty.current, props.onClose)
  }
  return (
    <BottomSheet visible={visible} withKeyboard={!props.readOnly && props.events.length === 0} onClose={requestClose}>
      <DayContent {...props} dirtyRef={dirty} busyRef={busy} />
    </BottomSheet>
  )
}

function confirmDiscard(dirty: boolean, go: () => void) {
  if (!dirty) return go()
  Alert.alert('저장하지 않고 닫을까요?', '적던 내용이 사라져요.', [
    { text: '계속 적기', style: 'cancel' },
    { text: '닫기', style: 'destructive', onPress: go },
  ])
}

function DayContent({ date, events, colors, readOnly, onClose, onChanged, onOpenDetail, dirtyRef, busyRef }: Props & {
  dirtyRef: React.RefObject<boolean>
  busyRef: React.RefObject<boolean>
}) {
  // 적어둔 게 없는 날은 바로 적는 화면으로 시작한다
  const [mode, setMode] = useState<Mode>(() => (!readOnly && events.length === 0 ? { name: 'edit', event: null } : { name: 'list' }))
  const label = format(parseDay(date), 'M월 d일 EEEE', { locale: ko })

  if (mode.name === 'edit') {
    const { event } = mode
    const back: Mode | null = event ? { name: 'view', event } : events.length > 0 ? { name: 'list' } : null
    return (
      <Editor
        key={event?.id ?? 'new'}
        event={event}
        initialDate={date}
        colors={colors}
        dirtyRef={dirtyRef}
        busyRef={busyRef}
        onBack={back ? () => confirmDiscard(dirtyRef.current, () => setMode(back)) : undefined}
        onDone={saved => {
          // 매년 반복 일정은 날짜를 바꿀 수 없으니 늘 보고 있던 날 그대로다
          const here = !!event && (event.is_recurring || coversDay(saved, date))
          onChanged(here ? date : saved.event_date)
          // 고친 뒤에는 바뀐 내용을 보여준다. 새로 적었거나 다른 날로 옮겼으면 닫는다
          if (event && here) setMode({ name: 'view', event: { ...event, ...saved } })
          else onClose()
        }}
      />
    )
  }

  dirtyRef.current = false // 목록과 보기에는 잃을 내용이 없다
  if (mode.name === 'view') {
    const { event } = mode
    return (
      <Viewer
        event={event}
        label={label}
        colors={colors}
        readOnly={readOnly}
        busyRef={busyRef}
        onBack={() => setMode({ name: 'list' })}
        onEdit={() => setMode({ name: 'edit', event })}
        onDeleted={() => { onChanged(date); onClose() }}
        onOpenDetail={() => onOpenDetail(event)}
      />
    )
  }

  return (
    <>
      <Text style={styles.dayTitle}>{label}</Text>
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} bounces={false}>
        {events.length === 0 && <Text style={styles.empty}>이 날은 일정이 없어요</Text>}
        {events.map((e, i) => (
          <TouchableOpacity
            key={e.id}
            style={[styles.row, i > 0 && styles.rowLine]}
            onPress={() => setMode({ name: 'view', event: e })}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            <View style={[styles.dot, { backgroundColor: colors.color }]} />
            <View style={styles.flex1}>
              <Text style={styles.rowTitle} numberOfLines={2}>{e.title}</Text>
              {hasMore(e) && <Text style={[styles.rowMore, { color: colors.deep }]}>{e.media?.length ? `사진 ${e.media.length}장` : '지역'} 있음</Text>}
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.faint} style={styles.rowArrow} />
          </TouchableOpacity>
        ))}
      </ScrollView>
      {!readOnly && (
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: colors.soft }]} onPress={() => setMode({ name: 'edit', event: null })} accessibilityRole="button">
          <Ionicons name="add" size={20} color={colors.deep} />
          <Text style={[styles.addText, { color: colors.deep }]}>적기</Text>
        </TouchableOpacity>
      )}
    </>
  )
}

// 일정 하나를 읽는 창. 고치기와 삭제는 여기서 시작한다
function Viewer({ event, label, colors, readOnly, busyRef, onBack, onEdit, onDeleted, onOpenDetail }: {
  event: CalendarEvent
  label: string
  colors: TabColors
  readOnly: boolean
  busyRef: React.RefObject<boolean>
  onBack: () => void
  onEdit: () => void
  onDeleted: () => void
  onOpenDetail: () => void
}) {
  const [deleting, setDeleting] = useState(false)

  const remove = async () => {
    if (busyRef.current) return
    busyRef.current = true
    setDeleting(true)
    try {
      await calendarApi.delete(event.id)
      onDeleted()
    } catch (e: any) {
      Alert.alert('삭제하지 못했어요', e.message)
      setDeleting(false)
    } finally {
      busyRef.current = false
    }
  }
  const confirmRemove = () => Alert.alert('이 일정을 삭제할까요?', `"${event.title}"`, [
    { text: '취소', style: 'cancel' },
    { text: '삭제', style: 'destructive', onPress: remove },
  ])

  return (
    <>
      <View style={styles.viewHeader}>
        <TouchableOpacity style={styles.back} onPress={onBack} disabled={deleting} hitSlop={8} accessibilityRole="button" accessibilityLabel="목록으로">
          <Ionicons name="chevron-back" size={20} color={COLORS.ink} />
          <Text style={styles.headerTitle}>{label}</Text>
        </TouchableOpacity>
        {!readOnly && (
          <View style={styles.viewActions}>
            <TouchableOpacity style={styles.textAction} onPress={confirmRemove} disabled={deleting} accessibilityRole="button">
              {deleting ? <ActivityIndicator size="small" color={COLORS.danger} /> : <Text style={styles.deleteText}>삭제</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.textAction} onPress={onEdit} disabled={deleting} accessibilityRole="button">
              <Text style={[styles.editText, { color: colors.deep }]}>수정</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.viewBody} bounces={false}>
        {lastDay(event) > event.event_date && <Text style={[styles.viewRange, { color: colors.deep }]}>{shortRange(event.event_date, lastDay(event))}</Text>}
        <Text style={styles.viewTitle} selectable>{event.title}</Text>
        {!!event.description && <Text style={styles.viewMemo} selectable>{event.description}</Text>}
      </ScrollView>
      {hasMore(event) && (
        <View style={styles.tools}>
          <ToolChip icon="image-outline" label="사진·지역 보기" active soft={colors.soft} deep={colors.deep} onPress={onOpenDetail} />
        </View>
      )}
    </>
  )
}

function Editor({ event, initialDate, colors, dirtyRef, busyRef, onBack, onDone }: {
  event: CalendarEvent | null
  initialDate: string
  colors: TabColors
  dirtyRef: React.RefObject<boolean>
  busyRef: React.RefObject<boolean>
  onBack?: () => void
  onDone: (saved: Pick<CalendarEvent, 'title' | 'description' | 'event_date' | 'end_date'>) => void
}) {
  const user = useAuthStore(s => s.user)
  const couple = useCoupleStore(s => s.couple)
  const [title, setTitle] = useState(event?.title ?? '')
  const [memo, setMemo] = useState(event?.description ?? '')
  // 여러 날 일정은 중간 날짜에서 열어도 원래 시작일·종료일을 보여준다
  const before = event ? { start: event.event_date, end: lastDay(event) } : { start: initialDate, end: initialDate }
  const [dates, setDates] = useState(before)
  const datesChanged = dates.start !== before.start || dates.end !== before.end
  const [pickingDate, setPickingDate] = useState(false)
  const [saving, setSaving] = useState(false)

  const dirty = title !== (event?.title ?? '') || memo !== (event?.description ?? '') || datesChanged
  // 새로 적을 때 날짜만 바꾼 것은 버려도 묻지 않는다
  dirtyRef.current = event ? dirty : !!(title.trim() || memo.trim())

  const save = async () => {
    if (!title.trim() || !couple || !user || busyRef.current) return
    const text = { title: title.trim(), description: memo.trim() || null }
    const end_date = dates.end > dates.start ? dates.end : null
    busyRef.current = true
    setSaving(true)
    try {
      if (event) {
        // 매년 반복 일정은 보고 있는 해의 날짜로 바뀌어 보이므로, 날짜는 직접 바꿨을 때만 저장한다
        await calendarApi.update(event.id, {
          ...text,
          ...(datesChanged ? { event_date: dates.start, ...(end_date || event.end_date ? { end_date } : {}) } : {}),
        })
      } else {
        // 개인 일정은 상대에게 알리지 않는다
        await calendarApi.create({
          couple_id: couple.id, created_by: user.id, owner_id: user.id, ...text,
          event_date: dates.start, ...(end_date ? { end_date } : {}), category: 'date', is_completed: false, is_recurring: false,
          icon: null, date_idea_id: null, region_code: null,
        })
      }
      Keyboard.dismiss()
      onDone({ ...text, event_date: dates.start, end_date })
    } catch (e: any) {
      Alert.alert('저장하지 못했어요', e.message)
      setSaving(false)
    } finally {
      busyRef.current = false
    }
  }

  return (
    <>
      <SheetHeader action="저장" color={colors.deep} disabled={!title.trim() || (!!event && !dirty)} busy={saving} onAction={save}>
        <TouchableOpacity style={styles.back} onPress={onBack} disabled={!onBack || saving} hitSlop={8} accessibilityLabel={onBack ? '뒤로' : undefined}>
          {onBack && <Ionicons name="chevron-back" size={20} color={COLORS.ink} />}
          <Text style={styles.headerTitle}>{event ? '일정 고치기' : '일정'}</Text>
        </TouchableOpacity>
      </SheetHeader>

      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextInput
          style={styles.title}
          value={title}
          onChangeText={setTitle}
          placeholder="새 일정을 적어보세요"
          placeholderTextColor="#A8979F"
          selectionColor={colors.color}
          accessibilityLabel="제목"
          autoFocus={!event}
        />
        <TextInput
          style={styles.memo}
          value={memo}
          onChangeText={setMemo}
          placeholder="내용 (선택)"
          placeholderTextColor="#A8979F"
          selectionColor={colors.color}
          accessibilityLabel="내용"
          multiline
          textAlignVertical="top"
        />
      </ScrollView>

      <View style={styles.tools}>
        {!event?.is_recurring && (
          <ToolChip
            icon="calendar-outline" label={dates.end > dates.start ? shortRange(dates.start, dates.end) : format(parseDay(dates.start), 'M월 d일 (E)', { locale: ko })}
            active soft={colors.soft} deep={colors.deep}
            onPress={() => { Keyboard.dismiss(); setPickingDate(true) }}
          />
        )}
      </View>

      <DatePickerModal
        visible={pickingDate} value={dates.start} end={dates.end} primary={colors.deep}
        onClose={() => setPickingDate(false)}
        onSelectRange={(start, end) => { setDates({ start, end }); setPickingDate(false) }}
      />
    </>
  )
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },

  // ── 목록 ──
  dayTitle: { fontFamily: FONTS.bold, fontSize: 19, color: COLORS.ink, marginTop: 6, marginBottom: 6 },
  empty: { fontFamily: FONTS.medium, fontSize: 16, color: COLORS.sub, paddingVertical: 24 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 13 },
  rowLine: { borderTopWidth: 1, borderTopColor: COLORS.line },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  rowTitle: { fontFamily: FONTS.semi, fontSize: 17, lineHeight: 25, color: COLORS.ink },
  rowMore: { fontFamily: FONTS.semi, fontSize: 13, marginTop: 4 },
  rowArrow: { alignSelf: 'center' },
  addBtn: { height: 50, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10 },
  addText: { fontFamily: FONTS.bold, fontSize: 16 },

  // ── 적기: 일정 등록 창(EventComposeSheet)과 같은 모양 ──
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 38 },
  headerTitle: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.ink },
  title: { fontFamily: FONTS.bold, fontSize: 21, color: COLORS.ink, paddingVertical: 4, paddingHorizontal: 0 },
  memo: {
    fontFamily: FONTS.medium, fontSize: 16, lineHeight: 24, color: COLORS.body,
    minHeight: 56, maxHeight: 200, paddingHorizontal: 0, paddingTop: 6, paddingBottom: 6,
  },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, marginBottom: 4 },

  // ── 보기 ──
  viewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 38, marginBottom: 10 },
  viewActions: { flexDirection: 'row', marginRight: -10 },
  textAction: { minWidth: 48, height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  viewBody: { minHeight: 120, paddingBottom: 8 },
  viewRange: { fontFamily: FONTS.semi, fontSize: 14, marginBottom: 4 },
  viewTitle: { fontFamily: FONTS.bold, fontSize: 21, lineHeight: 29, color: COLORS.ink },
  viewMemo: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 25, color: COLORS.body, marginTop: 8 },
  editText: { fontFamily: FONTS.bold, fontSize: 15 },
  deleteText: { fontFamily: FONTS.semi, fontSize: 15, color: COLORS.danger },
})
