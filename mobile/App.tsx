import React from 'react';
import { StyleSheet, View, Platform } from 'react-native';
import { enableScreens } from 'react-native-screens';

if (Platform.OS === 'web') {
  enableScreens(false);
}

import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import { FamilyProvider } from './src/context/FamilyContext';
import { ToastProvider } from './src/context/ToastContext';
import { SeniorModeProvider, useSeniorMode } from './src/context/SeniorModeContext';
import { ThemeProvider, useThemeMode } from './src/context/ThemeContext';
import { NotificationProvider, useNotifications } from './src/context/NotificationContext';
import { NotificationModal } from './src/components/common/NotificationModal';
import { MedicalAlarmModal } from './src/components/common/MedicalAlarmModal';
import { ErrorBoundary } from './src/components/common/ErrorBoundary';
import { RootNavigator } from './src/navigation/RootNavigator';
import { colors } from './src/theme';
import { useFonts } from 'expo-font';
import { APP_ICON_FONT } from './src/components/common/AppIcon';
import { installGlobalThemePatch } from './src/utils/globalThemePatch';

installGlobalThemePatch();

function GlobalAlarmOverlay() {
  const { activeAlarm, closeAlarm, checkInAlarm, skipAlarm, snoozeAlarm } = useNotifications();
  return (
    <MedicalAlarmModal
      visible={Boolean(activeAlarm)}
      data={activeAlarm}
      onClose={closeAlarm}
      onComplete={checkInAlarm}
      onSkip={skipAlarm}
      onSnooze={snoozeAlarm}
    />
  );
}

function AppFrame() {
  const { isDarkMode, colors: themeColors } = useThemeMode();
  const { isSeniorMode } = useSeniorMode();

  return (
    <View
      key={Platform.OS === 'web' ? (isSeniorMode ? 'senior-on' : 'senior-off') : `${isSeniorMode ? 'senior-on' : 'senior-off'}-${isDarkMode ? 'dark' : 'light'}`}
      style={[
        Platform.OS === 'web' ? styles.webFrame : styles.mobileFrame,
        { backgroundColor: themeColors.background }
      ]}
    >
      <ErrorBoundary fallbackTitle="Đã xảy ra sự cố trong phiên làm việc">
        <AuthProvider>
          <FamilyProvider>
            <NotificationProvider>
              <RootNavigator />
              <NotificationModal />
              <GlobalAlarmOverlay />
              <StatusBar style={isDarkMode ? 'light' : 'dark'} />
            </NotificationProvider>
          </FamilyProvider>
        </AuthProvider>
      </ErrorBoundary>
    </View>
  );
}

export default function App() {
  // Nạp font bộ icon (Material Design Icons) ngay khi mở app
  useFonts(APP_ICON_FONT);

  const appContent = (
    <ErrorBoundary fallbackTitle="Ứng dụng đang tự khôi phục...">
      <View style={styles.outerContainer}>
        <ToastProvider>
          <ThemeProvider>
            <SeniorModeProvider>
              <AppFrame />
            </SeniorModeProvider>
          </ThemeProvider>
        </ToastProvider>
      </View>
    </ErrorBoundary>
  );

  if (Platform.OS === 'web') {
    return appContent;
  }

  return <SafeAreaProvider>{appContent}</SafeAreaProvider>;
}

const styles = StyleSheet.create({
  outerContainer: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? '#0F172A' : colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  webFrame: {
    width: '100%',
    maxWidth: 480,
    height: '100%',
    maxHeight: '100%',
    backgroundColor: colors.background,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 25,
    elevation: 10,
    overflow: 'hidden',
  },
  mobileFrame: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
});
