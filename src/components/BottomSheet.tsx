import React, { useEffect, useState } from 'react'
import {
  View, Text, Pressable, TouchableOpacity, Modal, Keyboard, KeyboardAvoidingView,
  Platform, StyleSheet, ActivityIndicator,
} from 'react-native'
import Animated, { SlideInDown } from 'react-native-reanimated'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { COLORS, FONTS } from '../theme'

// 화면 아래에서 올라오는 창. 키보드가 올라오면 그 위로 따라 올라간다
export default function BottomSheet({ visible, onClose, children }: {
  visible: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  const insets = useSafeAreaInsets()
  const [keyboardUp, setKeyboardUp] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardUp(true))
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardUp(false))
    return () => { show.remove(); hide.remove() }
  }, [])

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.flex1}>
        <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.dim} onPress={onClose} accessibilityLabel="닫기" />
          <Animated.View entering={SlideInDown.duration(240)} style={[styles.sheet, { paddingBottom: keyboardUp ? 14 : insets.bottom + 18 }]}>
            {children}
          </Animated.View>
        </KeyboardAvoidingView>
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
  flex1: { flex: 1 },
  wrap: { flex: 1, justifyContent: 'flex-end' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(61,44,59,0.38)' },
  sheet: {
    backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 20, paddingTop: 16, maxHeight: '88%',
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
