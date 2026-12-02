import {
  useAudioRecorder as useExpoAudioRecorder,
  RecordingPresets as ExpoRecordingPresets,
  requestRecordingPermissionsAsync as requestExpoRecordingPermissionsAsync,
  setAudioModeAsync as setExpoAudioModeAsync,
} from 'expo-audio';
import { Platform } from 'react-native';

export const RecordingPresets = ExpoRecordingPresets;

export const requestRecordingPermissionsAsync = requestExpoRecordingPermissionsAsync;

export const setAudioModeAsync = setExpoAudioModeAsync;

export const useAudioRecorder = useExpoAudioRecorder;

/**
 * Chuyển đổi file ghi âm (file:// trên Mobile Native hoặc blob: trên Web) sang chuỗi base64 và mimeType
 */
export const readAudioUriAsBase64 = async (
  uri: string
): Promise<{ base64: string; mimeType: string } | null> => {
  if (!uri) return null;
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    const mimeType =
      blob.type ||
      (uri.endsWith('.webm')
        ? 'audio/webm'
        : uri.endsWith('.wav')
          ? 'audio/wav'
          : Platform.OS === 'web'
            ? 'audio/webm'
            : 'audio/mp4');

    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const clean = result.includes(',') ? result.split(',')[1] : result;
        resolve(clean);
      };
      reader.onerror = () => reject(new Error('Không thể đọc dữ liệu âm thanh'));
      reader.readAsDataURL(blob);
    });

    if (!base64) return null;
    return { base64, mimeType };
  } catch (err) {
    console.warn('Lỗi chuyển đổi âm thanh sang base64:', err);
    return null;
  }
};
