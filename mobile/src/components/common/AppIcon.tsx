import React from 'react';
import { StyleProp, StyleSheet, Text, TextStyle } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { EMOJI_ICON_COLOR, EMOJI_ICON_MAP } from './iconMap';

/**
 * Icon dùng chung toàn app, lấy từ bộ Material Design Icons (@expo/vector-icons/MaterialCommunityIcons)
 * thay cho emoji: hiển thị giống nhau trên mọi máy (emoji mỗi hãng vẽ một kiểu), đổi được màu và cỡ.
 *
 * - Đặt độc lập: <AppIcon name="pill" size={22} color="#129477" />
 *   hoặc truyền style của ô chữ cũ: <AppIcon name="pill" style={styles.icon} /> (lấy fontSize/color từ style)
 * - Đặt trong dòng chữ: <Text>…<AppIcon name="camera-outline" /> Chụp ảnh</Text>
 *   (không truyền size/color thì kế thừa cỡ chữ và màu của dòng chữ chứa nó)
 */

const glyphMap = MaterialCommunityIcons.getRawGlyphMap();
const FONT_FAMILY = Object.keys(MaterialCommunityIcons.font)[0];

export type AppIconName = keyof typeof glyphMap;

/** Màu mặc định cho icon đứng riêng khi style không chỉ định màu */
export const ICON_TINT = '#129477';

const stripVs = (s: string) => s.split(String.fromCharCode(0xfe0f)).join('');

/** Tên icon hợp lệ, hoặc emoji cũ (tự đổi sang icon tương ứng) */
const resolveName = (name: string): { glyph?: number; tint?: string } => {
  if (typeof (glyphMap as any)[name] === 'number') return { glyph: (glyphMap as any)[name] };
  const key = stripVs(name).trim();
  const mapped = EMOJI_ICON_MAP[key];
  if (mapped && typeof (glyphMap as any)[mapped] === 'number') return { glyph: (glyphMap as any)[mapped], tint: EMOJI_ICON_COLOR[key] };
  return {};
};

interface AppIconProps {
  /** Tên icon Material Design (vd. "pill") — hoặc emoji cũ như "💊" để tự đổi */
  name: AppIconName | (string & {});
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
  /** Icon đứng riêng (không nằm trong dòng chữ): tự dùng màu ICON_TINT nếu style không có màu */
  standalone?: boolean;
  accessibilityLabel?: string;
}

export const AppIcon: React.FC<AppIconProps> = ({ name, size, color, style, standalone, accessibilityLabel }) => {
  const { glyph: code, tint } = resolveName(String(name || ''));
  const flat = StyleSheet.flatten(style) || {};
  const resolvedColor = color || tint || (flat as TextStyle).color || (standalone ? ICON_TINT : undefined);
  // Không có icon tương ứng: hiển thị nguyên ký tự cũ để không mất thông tin
  if (typeof code !== 'number') {
    return <Text style={style}>{name}</Text>;
  }
  const resolvedSize = size || (flat as TextStyle).fontSize;
  return (
    <Text
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'auto' : 'no-hide-descendants'}
      allowFontScaling={false}
      selectable={false}
      {...({ dataSet: { noSeniorScale: 'true' } } as any)}
      style={[
        style,
        styles.base,
        resolvedSize ? { fontSize: resolvedSize, lineHeight: Math.round(resolvedSize * 1.15) } : null,
        resolvedColor ? { color: resolvedColor } : null,
      ]}
    >
      {String.fromCodePoint(code)}
    </Text>
  );
};

const escapeRe = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EMOJI_SPLIT_RE = new RegExp(`(${Object.keys(EMOJI_ICON_MAP).map(escapeRe).join('|')})\\uFE0F?`, 'gu');

/**
 * Chuỗi có emoji (vd. nhãn dữ liệu "🧪 Xét nghiệm") → các phần tử để đặt trong <Text>: emoji thành icon.
 * Giá trị không phải chuỗi hoặc không có emoji được trả về nguyên vẹn.
 */
export const withIcons = (value: any): any => {
  if (typeof value !== 'string' || !value) return value;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of value.matchAll(EMOJI_SPLIT_RE)) {
    if ((m.index ?? 0) > last) parts.push(value.slice(last, m.index));
    parts.push(<AppIcon key={`i${i++}`} name={m[1]} />);
    last = (m.index ?? 0) + m[0].length;
  }
  if (!parts.length) return value;
  if (last < value.length) parts.push(value.slice(last));
  return parts;
};

/** Font icon cần nạp trước (gọi trong App.tsx) */
export const APP_ICON_FONT = MaterialCommunityIcons.font;

const styles = StyleSheet.create({
  base: { fontFamily: FONT_FAMILY, fontWeight: 'normal', fontStyle: 'normal' },
});
