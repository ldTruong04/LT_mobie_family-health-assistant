import React, { createContext, useContext, useState, useEffect } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { colors as lightColors, darkColors } from '../theme/colors';

interface ThemeContextType {
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  colors: typeof lightColors;
}

const ThemeContext = createContext<ThemeContextType>({
  isDarkMode: false,
  toggleDarkMode: () => {},
  colors: lightColors,
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);

  const syncGlobalDarkFlag = (enabled: boolean) => {
    (globalThis as any).__FHA_DARK_MODE__ = enabled;
  };

  useEffect(() => {
    const loadTheme = async () => {
      try {
        const saved = await SecureStore.getItemAsync('fha_theme_mode');
        if (saved === 'dark') {
          syncGlobalDarkFlag(true);
          setIsDarkMode(true);
        }
      } catch (e) {
        try {
          if (typeof localStorage !== 'undefined') {
            const webSaved = localStorage.getItem('fha_theme_mode');
            if (webSaved === 'dark') {
              syncGlobalDarkFlag(true);
              setIsDarkMode(true);
            }
          }
        } catch (err) {}
      }
    };
    loadTheme();
  }, []);

  const toggleDarkMode = async () => {
    const nextState = !isDarkMode;
    syncGlobalDarkFlag(nextState);
    setIsDarkMode(nextState);
    try {
      await SecureStore.setItemAsync('fha_theme_mode', nextState ? 'dark' : 'light');
    } catch (e) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('fha_theme_mode', nextState ? 'dark' : 'light');
        }
      } catch (err) {}
    }
  };

  // Trên Web, Dark Mode được áp dụng đồng bộ 100% toàn bộ màn hình/modal qua CSS root filter
  // để tránh hiện tượng đảo màu kép hoặc chỗ sáng chỗ tối không đồng nhất.
  const activeColors = Platform.OS === 'web' ? lightColors : (isDarkMode ? darkColors : lightColors);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const styleId = 'fha-dark-mode-css';
      let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        styleEl.textContent = `
          html.fha-dark {
            filter: invert(0.91) hue-rotate(180deg);
            background-color: #0f172a !important;
          }
          html.fha-dark img,
          html.fha-dark video,
          html.fha-dark canvas,
          html.fha-dark [data-no-dark-invert="true"] {
            filter: invert(1) hue-rotate(180deg);
          }
        `;
        document.head.appendChild(styleEl);
      }

      if (isDarkMode) {
        document.documentElement.classList.add('fha-dark');
        document.documentElement.style.colorScheme = 'dark';
      } else {
        document.documentElement.classList.remove('fha-dark');
        document.documentElement.style.colorScheme = 'light';
      }
    }
  }, [isDarkMode]);

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleDarkMode, colors: activeColors }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useThemeMode = () => useContext(ThemeContext);
