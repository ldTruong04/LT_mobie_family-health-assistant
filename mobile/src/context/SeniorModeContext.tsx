import React, { createContext, useContext, useState, useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';
import { applySeniorTypography } from '../theme/typography';

export const SENIOR_FONT_SCALE = 1.25;
export const SENIOR_SPACING_SCALE = 1.2;

let currentSeniorModeState = false;
export const getGlobalSeniorMode = () => currentSeniorModeState;

const syncGlobalSeniorMode = (enabled: boolean) => {
  currentSeniorModeState = enabled;
  (globalThis as any).__FHA_SENIOR_MODE__ = enabled;
  applySeniorTypography(enabled);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.seniorMode = enabled ? 'true' : 'false';
  }
};

interface SeniorModeContextType {
  isSeniorMode: boolean;
  toggleSeniorMode: () => void;
  scaleFont: (baseSize: number) => number;
  scaleSpacing: (baseSpacing: number) => number;
}

const SeniorModeContext = createContext<SeniorModeContextType>({
  isSeniorMode: false,
  toggleSeniorMode: () => {},
  scaleFont: (size) => size,
  scaleSpacing: (pad) => pad,
});

export const SeniorModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isSeniorMode, setIsSeniorMode] = useState<boolean>(false);

  useEffect(() => {
    const loadMode = async () => {
      try {
        const saved = await SecureStore.getItemAsync('fha_senior_mode');
        if (saved === 'true') {
          syncGlobalSeniorMode(true);
          setIsSeniorMode(true);
          return;
        }
      } catch (e) {}
      try {
        if (typeof localStorage !== 'undefined') {
          const webSaved = localStorage.getItem('fha_senior_mode');
          if (webSaved === 'true') {
            syncGlobalSeniorMode(true);
            setIsSeniorMode(true);
          }
        }
      } catch (err) {}
    };
    loadMode();
  }, []);

  const toggleSeniorMode = async () => {
    const nextState = !isSeniorMode;
    syncGlobalSeniorMode(nextState);
    setIsSeniorMode(nextState);
    try {
      await SecureStore.setItemAsync('fha_senior_mode', nextState ? 'true' : 'false');
    } catch (e) {}
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('fha_senior_mode', nextState ? 'true' : 'false');
      }
    } catch (err) {}
  };

  const scaleFont = (baseSize: number) => {
    const val = isSeniorMode ? Math.round(baseSize * SENIOR_FONT_SCALE) : baseSize;
    if (isSeniorMode) {
      // Đánh dấu bằng phần thập phân 0.01 để interceptor toàn cục nhận biết giá trị đã được scale qua scaleFont()
      return val + 0.01;
    }
    return val;
  };

  const scaleSpacing = (baseSpacing: number) => {
    return isSeniorMode ? Math.round(baseSpacing * SENIOR_SPACING_SCALE) : baseSpacing;
  };

  return (
    <SeniorModeContext.Provider value={{ isSeniorMode, toggleSeniorMode, scaleFont, scaleSpacing }}>
      {children}
    </SeniorModeContext.Provider>
  );
};

export const useSeniorMode = () => useContext(SeniorModeContext);
