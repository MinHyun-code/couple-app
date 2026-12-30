import { Alert } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import * as ImageManipulator from 'expo-image-manipulator'

// 사진 여러 장 고르기 → 업로드용으로 줄인 파일 주소 목록 (취소하면 빈 배열)
export async function pickPhotos(): Promise<string[]> {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (status !== 'granted') {
    Alert.alert('권한 필요', '사진 접근 권한이 필요해요.')
    return []
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    quality: 0.8,
  })
  if (result.canceled) return []
  return Promise.all(result.assets.map(async asset => {
    const compressed = await ImageManipulator.manipulateAsync(
      asset.uri,
      [{ resize: { width: 1200 } }],
      { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
    )
    return compressed.uri
  }))
}
