import React from 'react';
import { Platform, StyleSheet, Text, TextInput } from 'react-native';
import { SENIOR_FONT_SCALE } from '../context/SeniorModeContext';

const DARK_BG_MAP: Record<string, string> = {
  '#ffffff': '#1E293B',
  '#fff': '#1E293B',
  'white': '#1E293B',
  '#f8fafc': '#0F172A',
  '#f9fafb': '#0F172A',
  '#fafafa': '#0F172A',
  '#f3f4f6': '#1E293B',
  '#f1f5f9': '#334155',
  '#e2e8f0': '#334155',
  '#e5e7eb': '#334155',
  '#e6f4f1': '#133831',
  '#f0fdfa': '#112E2C',
  '#ecfdf5': '#064E3B',
  '#f0fdf4': '#064E3B',
  '#dcfce7': '#064E3B',
  '#eff6ff': '#172554',
  '#e0f2fe': '#0C4A6E',
  '#eef2ff': '#1E1B4B',
  '#fef2f2': '#450A0A',
  '#fee2e2': '#450A0A',
  '#fffbeb': '#451A03',
  '#fef3c7': '#451A03',
  '#fefce8': '#422006',
  '#fff8db': '#422006',
  '#fffbea': '#422006',
};

const DARK_BORDER_MAP: Record<string, string> = {
  '#e2e8f0': '#334155',
  '#cbd5e1': '#475569',
  '#f1f5f9': '#334155',
  '#e5e7eb': '#334155',
  '#d1d5db': '#475569',
  '#d1fae5': '#065F46',
  '#bbf7d0': '#065F46',
  '#bfdbfe': '#1E40AF',
  '#fecaca': '#7F1D1D',
  '#fde68a': '#78350F',
};

const DARK_TEXT_MAP: Record<string, string> = {
  '#0f172a': '#F8FAFC',
  '#1e293b': '#F1F5F9',
  '#111827': '#F8FAFC',
  '#1f2937': '#F1F5F9',
  '#334155': '#E2E8F0',
  '#374151': '#E2E8F0',
  '#475569': '#CBD5E1',
  '#4b5563': '#CBD5E1',
  '#64748b': '#94A3B8',
  '#6b7280': '#94A3B8',
  '#000000': '#F8FAFC',
  '#000': '#F8FAFC',
  'black': '#F8FAFC',
  '#166534': '#86EFAC',
  '#15803d': '#86EFAC',
  '#047857': '#6EE7B7',
  '#065f46': '#6EE7B7',
  '#1e3a8a': '#93C5FD',
  '#1d4ed8': '#93C5FD',
  '#92400e': '#FCD34D',
  '#b45309': '#FCD34D',
  '#991b1b': '#FCA5A5',
  '#b91c1c': '#FCA5A5',
};

function transformProps(type: any, props: any): any {
  const g = globalThis as any;
  if (!props) return props;

  const enableNativeDark = Platform.OS !== 'web' && Boolean(g.__FHA_DARK_MODE__);
  const enableSenior = Boolean(g.__FHA_SENIOR_MODE__);
  if (!enableNativeDark && !enableSenior) return props;

  const isTextLike =
    type === Text ||
    type === TextInput ||
    type?.displayName === 'Text' ||
    type?.displayName === 'TextInput';
  const hasStyle = Boolean(props.style);
  let nextStyle = props.style;
  let styleChanged = false;

  if (enableNativeDark && (hasStyle || isTextLike)) {
    const flat = hasStyle ? (StyleSheet.flatten(props.style) || {}) : {};
    const darkOverride: any = {};

    if (typeof flat.backgroundColor === 'string') {
      const mappedBg = DARK_BG_MAP[flat.backgroundColor.trim().toLowerCase()];
      if (mappedBg) darkOverride.backgroundColor = mappedBg;
    }
    if (typeof flat.borderColor === 'string') {
      const mappedBd = DARK_BORDER_MAP[flat.borderColor.trim().toLowerCase()];
      if (mappedBd) darkOverride.borderColor = mappedBd;
    }
    if (typeof flat.borderTopColor === 'string') {
      const mappedBd = DARK_BORDER_MAP[flat.borderTopColor.trim().toLowerCase()];
      if (mappedBd) darkOverride.borderTopColor = mappedBd;
    }
    if (typeof flat.borderBottomColor === 'string') {
      const mappedBd = DARK_BORDER_MAP[flat.borderBottomColor.trim().toLowerCase()];
      if (mappedBd) darkOverride.borderBottomColor = mappedBd;
    }
    if (isTextLike) {
      if (typeof flat.color === 'string') {
        const mappedText = DARK_TEXT_MAP[flat.color.trim().toLowerCase()];
        if (mappedText) darkOverride.color = mappedText;
      } else {
        darkOverride.color = '#F8FAFC';
      }
    }

    if (Object.keys(darkOverride).length > 0) {
      nextStyle = hasStyle ? [nextStyle, darkOverride] : darkOverride;
      styleChanged = true;
    }
  }

  if (enableSenior && isTextLike) {
    const noScale = props.dataSet?.noSeniorScale === 'true';
    if (!noScale) {
      const flat = hasStyle ? (StyleSheet.flatten(props.style) || {}) : {};
      const rawFontSize = typeof flat.fontSize === 'number' ? flat.fontSize : 14;
      const alreadyScaledByHook = Math.abs((rawFontSize % 1) - 0.01) < 0.002;

      if (alreadyScaledByHook) {
        const cleanOverride: any = { fontSize: Math.round(rawFontSize) };
        if (typeof flat.lineHeight === 'number' && Math.abs((flat.lineHeight % 1) - 0.01) < 0.002) {
          cleanOverride.lineHeight = Math.round(flat.lineHeight);
        }
        nextStyle = nextStyle ? [nextStyle, cleanOverride] : cleanOverride;
        styleChanged = true;
      } else if (rawFontSize > 0 && rawFontSize <= 36) {
        const scaledOverride: any = { fontSize: Math.round(rawFontSize * SENIOR_FONT_SCALE) };
        if (typeof flat.lineHeight === 'number') {
          scaledOverride.lineHeight = Math.round(flat.lineHeight * SENIOR_FONT_SCALE);
        }
        nextStyle = nextStyle ? [nextStyle, scaledOverride] : scaledOverride;
        styleChanged = true;
      }
    }
  }

  return styleChanged ? { ...props, style: nextStyle } : props;
}

export const installGlobalThemePatch = () => {
  const g = globalThis as any;
  if (g.__FHA_GLOBAL_THEME_PATCHED__) return;
  g.__FHA_GLOBAL_THEME_PATCHED__ = true;

  // 1. Patch React.createElement (classic runtime)
  try {
    const origCreateElement = React.createElement;
    (React as any).createElement = function (type: any, props: any, ...children: any[]) {
      return origCreateElement.apply(this, [type, transformProps(type, props), ...children] as any);
    };
  } catch {}

  // 2. Patch react/jsx-runtime (React 19 automatic runtime trên Android/iOS/Web)
  try {
    const jsxRuntime = require('react/jsx-runtime');
    if (jsxRuntime && typeof jsxRuntime.jsx === 'function') {
      const origJsx = jsxRuntime.jsx;
      jsxRuntime.jsx = function (type: any, props: any, key: any) {
        return origJsx(type, transformProps(type, props), key);
      };
    }
    if (jsxRuntime && typeof jsxRuntime.jsxs === 'function') {
      const origJsxs = jsxRuntime.jsxs;
      jsxRuntime.jsxs = function (type: any, props: any, key: any) {
        return origJsxs(type, transformProps(type, props), key);
      };
    }
  } catch {}

  // 3. Patch react/jsx-dev-runtime (chế độ dev trên Expo Go / Metro)
  try {
    const jsxDevRuntime = require('react/jsx-dev-runtime');
    if (jsxDevRuntime && typeof jsxDevRuntime.jsxDEV === 'function') {
      const origJsxDEV = jsxDevRuntime.jsxDEV;
      jsxDevRuntime.jsxDEV = function (type: any, props: any, ...rest: any[]) {
        return origJsxDEV(type, transformProps(type, props), ...rest);
      };
    }
  } catch {}
};
