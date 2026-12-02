import { Platform, Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

export interface CapturedImageResult {
  uri: string;
  base64?: string;
  name?: string;
}

/**
 * Thu nhỏ & nén ảnh trên Web trước khi gửi AI (ảnh điện thoại gốc 5-12MB làm request chậm/timeout).
 * Giữ cạnh dài tối đa 1800px – đủ nét để AI đọc chữ viết tay và số LCD.
 */
const compressImageFileWeb = (file: File, maxSide = 1800, quality = 0.85): Promise<{ dataUrl: string; base64: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const originalDataUrl = reader.result as string;
      const img = new (window as any).Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('no_ctx');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({ dataUrl, base64: dataUrl.split(',')[1] });
        } catch {
          resolve({ dataUrl: originalDataUrl, base64: originalDataUrl.split(',')[1] || originalDataUrl });
        }
      };
      // Định dạng trình duyệt không vẽ được (VD: HEIC) → gửi nguyên bản cho AI tự xử lý
      img.onerror = () => resolve({ dataUrl: originalDataUrl, base64: originalDataUrl.split(',')[1] || originalDataUrl });
      img.src = originalDataUrl;
    };
    reader.readAsDataURL(file);
  });

/**
 * Mở Camera chụp ảnh trực tiếp (Hỗ trợ cả Native Expo Go và Mobile Browser Web)
 */
export const takePhotoWithCamera = async (): Promise<CapturedImageResult | null> => {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      try {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        // Attribute capture="environment" kích hoạt camera sau của điện thoại trên trình duyệt di động
        input.setAttribute('capture', 'environment');
        input.style.display = 'none';

        input.onchange = (e: any) => {
          const file = e.target?.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          compressImageFileWeb(file)
            .then(({ dataUrl, base64 }) => resolve({ uri: dataUrl, base64, name: file.name }))
            .catch(() => resolve(null));
        };

        // Huỷ chọn nếu người dùng đóng hộp thoại mà không chụp
        input.oncancel = () => resolve(null);

        document.body.appendChild(input);
        input.click();
        setTimeout(() => {
          if (document.body.contains(input)) {
            document.body.removeChild(input);
          }
        }, 1000);
      } catch (err) {
        console.warn('Lỗi mở camera web:', err);
        resolve(null);
      }
    });
  }

  // Trên thiết bị di động Native (Expo Go Android / iOS)
  try {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Quyền truy cập Camera',
        'Vui lòng cấp quyền mở Camera trong Cài đặt của điện thoại để chụp ảnh.'
      );
      return null;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.7,
      base64: true,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    const dataUri = asset.base64
      ? (asset.base64.startsWith('data:') ? asset.base64 : `data:image/jpeg;base64,${asset.base64}`)
      : asset.uri;
    return {
      uri: dataUri,
      base64: asset.base64 || undefined,
      name: asset.fileName || 'camera_photo.jpg',
    };
  } catch (error: any) {
    console.warn('Lỗi mở camera thiết bị:', error);
    Alert.alert('Không thể mở Camera', error?.message || 'Thiết bị không hỗ trợ hoặc xảy ra lỗi.');
    return null;
  }
};

/**
 * Chọn ảnh từ Thư viện (Album ảnh / Bộ sưu tập)
 */
export const pickPhotoFromGallery = async (): Promise<CapturedImageResult | null> => {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      try {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.style.display = 'none';

        input.onchange = (e: any) => {
          const file = e.target?.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          compressImageFileWeb(file)
            .then(({ dataUrl, base64 }) => resolve({ uri: dataUrl, base64, name: file.name }))
            .catch(() => resolve(null));
        };

        input.oncancel = () => resolve(null);

        document.body.appendChild(input);
        input.click();
        setTimeout(() => {
          if (document.body.contains(input)) {
            document.body.removeChild(input);
          }
        }, 1000);
      } catch (err) {
        console.warn('Lỗi mở thư viện web:', err);
        resolve(null);
      }
    });
  }

  // Native Expo Go
  try {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Quyền truy cập Thư viện ảnh',
        'Vui lòng cấp quyền truy cập bộ sưu tập ảnh để chọn tài liệu.'
      );
      return null;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.7,
      base64: true,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    const dataUri = asset.base64
      ? (asset.base64.startsWith('data:') ? asset.base64 : `data:image/jpeg;base64,${asset.base64}`)
      : asset.uri;
    return {
      uri: dataUri,
      base64: asset.base64 || undefined,
      name: asset.fileName || 'gallery_photo.jpg',
    };
  } catch (error: any) {
    console.warn('Lỗi mở thư viện ảnh:', error);
    Alert.alert('Không thể mở Thư viện', error?.message || 'Xảy ra lỗi khi mở album ảnh.');
    return null;
  }
};

/**
 * Trích xuất mã mời gia đình từ kết quả quét QR (hỗ trợ cả JSON payload và plain code)
 */
export const extractInviteCodeFromRaw = (raw: string): string => {
  const trimmed = raw.trim();
  // Nếu là chuỗi JSON payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.inviteCode) return String(parsed.inviteCode).toUpperCase();
      if (parsed.code) return String(parsed.code).toUpperCase();
    } catch {
      // bỏ qua lỗi json
    }
  }

  // Regex tìm mã dạng FH + 4-6 ký tự hoặc mã 6-8 chữ/số viết hoa
  const fhMatch = trimmed.match(/FH[A-Z0-9]{4,8}/i);
  if (fhMatch) {
    return fhMatch[0].toUpperCase();
  }

  const codeMatch = trimmed.match(/[A-Z0-9]{6,8}/i);
  if (codeMatch) {
    return codeMatch[0].toUpperCase();
  }

  return trimmed.toUpperCase();
};

/**
 * Quét nhận diện mã QR từ ảnh (Hỗ trợ BarcodeDetector trên Web & AI Vision Decoder trên Expo Go Native)
 */
export const scanQRFromImageUri = async (imageUri: string, imageBase64?: string): Promise<string | null> => {
  // 1. Thử quét nhanh bằng Web BarcodeDetector nếu chạy trên trình duyệt hỗ trợ
  if (Platform.OS === 'web' && typeof window !== 'undefined' && 'BarcodeDetector' in window) {
    try {
      const BarcodeDetectorClass = (window as any).BarcodeDetector;
      const detector = new BarcodeDetectorClass({ formats: ['qr_code'] });
      
      const img = new (window as any).Image();
      img.crossOrigin = 'anonymous';
      img.src = imageUri;

      await new Promise((resolve, reject) => {
        img.onload = () => resolve(true);
        img.onerror = () => reject(new Error('Lỗi tải ảnh'));
      });

      const detected = await detector.detect(img);
      if (detected && detected.length > 0) {
        const raw = detected[0].rawValue || '';
        return extractInviteCodeFromRaw(raw);
      }
    } catch (e) {
      console.warn('BarcodeDetector không quét được:', e);
    }
  }

  // 2. Quét thực tế trên Expo Go (iOS / Android Native) hoặc Web fallback thông qua AI Vision Decoder
  try {
    const { familyService } = await import('../api/family.service');
    let base64Payload = imageBase64;
    if (!base64Payload && imageUri && imageUri.startsWith('data:')) {
      base64Payload = imageUri;
    }
    const res = await familyService.scanQRCode({
      imageBase64: base64Payload,
      imageUrl: (!base64Payload && imageUri.startsWith('http')) ? imageUri : undefined,
    });
    if (res && res.inviteCode) {
      return extractInviteCodeFromRaw(res.inviteCode);
    }
  } catch (err) {
    console.warn('Lỗi quét QR bằng AI Vision backend:', err);
  }

  return null;
};

/**
 * Trích xuất danh sách ảnh bệnh án đính kèm an toàn từ nhiều định dạng:
 * - JSON string mảng ảnh: '["data:image/...", "https:..."]'
 * - Mảng string: ['data:image/...']
 * - Chuỗi Data URI đơn lẻ: 'data:image/jpeg;base64,...'
 * - Chuỗi URL đơn lẻ hoặc phân tách bởi dấu phẩy (nếu không phải data URI)
 */
export const parseDocumentImages = (rawDocs: any): string[] => {
  if (!rawDocs) return [];
  if (Array.isArray(rawDocs)) {
    return rawDocs.filter((x): x is string => typeof x === 'string' && Boolean(x.trim()));
  }
  if (typeof rawDocs === 'string') {
    const trimmed = rawDocs.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.filter((x): x is string => typeof x === 'string' && Boolean(x.trim()));
        }
      } catch {}
    }
    // Chuỗi base64 data URL hoàn chỉnh (chứa dấu phẩy của header data:image/...)
    if (trimmed.startsWith('data:image/')) {
      return [trimmed];
    }
    // Nếu là chuỗi URL http/https hoặc file
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('file:') || trimmed.startsWith('blob:')) {
      if (trimmed.includes(',')) {
        return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
      }
      return [trimmed];
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};
