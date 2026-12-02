import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { AppIcon } from './AppIcon';

interface UserAvatarProps {
  uri?: string | null;
  size?: number;
}

/** Ảnh đại diện tròn; chưa có ảnh thì dùng ảnh đại diện mặc định. */
export const UserAvatar: React.FC<UserAvatarProps> = ({ uri, size = 88 }) => {
  const radius = size / 2;
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: radius, backgroundColor: '#E2E8F0' }} />;
  }
  return (
    <View style={[styles.placeholder, { width: size, height: size, borderRadius: radius }]}>
      <AppIcon name="account" size={Math.round(size * 0.62)} color="#FFFFFF" standalone />
    </View>
  );
};

/**
 * Cho người dùng chọn ảnh, cắt vuông và thu về 256×256 JPEG.
 * Trả về data URI để lưu, hoặc null nếu người dùng hủy.
 */
export const pickAvatarImage = async (): Promise<string | null> => {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Ứng dụng cần quyền truy cập thư viện ảnh để đổi ảnh đại diện.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const side = Math.min(asset.width || 256, asset.height || 256);
  const actions: ImageManipulator.Action[] = [];
  if (asset.width && asset.height && asset.width !== asset.height) {
    actions.push({
      crop: {
        originX: Math.round((asset.width - side) / 2),
        originY: Math.round((asset.height - side) / 2),
        width: side,
        height: side,
      },
    });
  }
  actions.push({ resize: { width: 256, height: 256 } });
  const out = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: 0.75,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  return out.base64 ? `data:image/jpeg;base64,${out.base64}` : null;
};

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
