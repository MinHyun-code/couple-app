import React, { useEffect, useRef } from 'react'
import {
  View, Text, Pressable, TouchableOpacity, Modal, Keyboard,
  Platform, StyleSheet, ActivityIndicator, useWindowDimensions, type LayoutChangeEvent,
} from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { COLORS, FONTS } from '../theme'

// 아이폰 키패드가 움직이는 방식(스프링)과 같은 곡선. 창과 키패드가 한 덩어리로 움직여 보이게 한다
const KEYBOARD_MOVE = {
  duration: 500,
  easing: (t: number) => {
    'worklet'
    const x = 9.13 * t
    return t >= 1 ? 1 : 1 - (1 + x) * Math.exp(-x)
  },
}
const KEYBOARD_WAIT = 450 // 키패드가 안 뜨면(외장 키보드 등) 이만큼만 기다리고 창을 올린다
const FADE_OUT = 350 // 닫을 때 창이 다 사라지는 시간

// 화면 아래에서 올라오는 창. 키패드가 올라오면 그 위로 따라 올라간다
// withKeyboard: 열리자마자 키패드가 뜨는 창. 키패드가 움직이기 시작할 때 창도 같이 출발한다
export default function BottomSheet({ visible, withKeyboard, onClose, children }: {
  visible: boolean
  withKeyboard?: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  const insets = useSafeAreaInsets()
  const { height: screenH } = useWindowDimensions()
  const restPad = insets.bottom + 18

  const offset = useSharedValue(screenH) // 0이면 다 올라온 상태
  const pad = useSharedValue(restPad)    // 창 아래 여백. 키패드 뒤까지 창이 이어지게 키패드 높이를 포함한다
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }],
    paddingBottom: pad.value,
  }))

  // sheetH: 여백을 restPad로 했을 때의 창 높이 (0이면 아직 못 쟀음), padTo: 여백이 도착할 값
  const state = useRef({ open: false, risen: false, ready: false, sheetH: 0, padTo: restPad }).current

  const rise = () => {
    if (!state.open || state.risen || !state.ready || state.sheetH === 0) return
    state.risen = true
    // 아직 화면 밖이라 여백은 바로 맞춰두고, 창 높이만큼만 올린다
    pad.value = state.padTo
    offset.value = state.sheetH + state.padTo - restPad
    offset.value = withTiming(0, KEYBOARD_MOVE)
  }

  const movePad = (to: number) => {
    state.padTo = to
    if (state.risen) pad.value = withTiming(to, KEYBOARD_MOVE)
  }

  useEffect(() => {
    if (!visible) return
    Object.assign(state, { open: true, risen: false, ready: !withKeyboard, padTo: restPad })
    rise()
    const timer = setTimeout(() => { state.ready = true; rise() }, KEYBOARD_WAIT)

    const ios = Platform.OS === 'ios'
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', e => {
      // 안드로이드는 화면 자체가 키패드 위로 줄어들어서 높이를 더하지 않는다
      movePad((ios ? e.endCoordinates.height : 0) + 14)
      state.ready = true
      rise()
    })
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => movePad(restPad))

    return () => {
      clearTimeout(timer)
      show.remove()
      hide.remove()
      state.open = false
      // 창이 다 사라진 다음, 다시 열 때를 위해 화면 밖으로 돌려놓는다
      setTimeout(() => {
        if (state.open) return
        state.sheetH = 0
        offset.value = screenH
        pad.value = restPad
      }, FADE_OUT)
    }
  }, [visible])

  const onSheetLayout = (e: LayoutChangeEvent) => {
    if (state.risen) return
    state.sheetH = e.nativeEvent.layout.height
    rise()
  }

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.wrap}>
        <Pressable style={styles.dim} onPress={onClose} accessibilityLabel="닫기" />
        <Animated.View onLayout={onSheetLayout} style={[styles.sheet, { maxHeight: screenH - insets.top - 40 }, sheetStyle]}>
          {children}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  )
}

// 창 맨 위 줄: 왼쪽 제목(또는 탭) + 오른쪽 저장 버튼
export function SheetHeader({ children, title, action, color, disabled, busy, onAction }: {
  children?: React.ReactNode
  title?: string
  action: string
  color: string
  disabled?: boolean
  busy?: boolean
  onAction: () => void
}) {
  return (
    <View style={styles.header}>
      {children ?? <Text style={styles.title}>{title}</Text>}
      <TouchableOpacity
        style={[styles.action, { backgroundColor: color }, disabled && !busy && styles.actionOff]}
        onPress={onAction}
        disabled={disabled || busy}
        accessibilityRole="button"
      >
        {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.actionText}>{action}</Text>}
      </TouchableOpacity>
    </View>
  )
}

// 되돌릴 수 없는 일을 하기 전에 한 번 더 묻는 창
export function ConfirmSheet({ visible, title, message, action, color, onClose, onConfirm }: {
  visible: boolean
  title: string
  message: string
  action: string
  color: string
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text style={styles.confirmTitle}>{title}</Text>
      <Text style={styles.confirmMessage}>{message}</Text>
      <View style={styles.confirmRow}>
        <TouchableOpacity style={[styles.confirmBtn, styles.cancelBtn]} onPress={onClose}>
          <Text style={styles.cancelText}>취소</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: color }]} onPress={onConfirm}>
          <Text style={styles.actionText}>{action}</Text>
        </TouchableOpacity>
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(61,44,59,0.38)' },
  sheet: {
    backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 20, paddingTop: 16,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 38, marginBottom: 12 },
  title: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.ink },
  action: { minWidth: 62, height: 38, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  actionOff: { opacity: 0.35 },
  actionText: { fontFamily: FONTS.bold, fontSize: 15, color: '#fff' },
  confirmTitle: { fontFamily: FONTS.bold, fontSize: 21, color: COLORS.ink, marginTop: 8 },
  confirmMessage: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 24, color: COLORS.body, marginTop: 8, marginBottom: 20 },
  confirmRow: { flexDirection: 'row', gap: 10 },
  confirmBtn: { flex: 1, height: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { backgroundColor: COLORS.field },
  cancelText: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.body },
})
