import React from 'react';
import { Platform } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { navigationRef, navigate } from './navigationRef';
import { createUniversalStackNavigator } from './createUniversalStackNavigator';
import { RootStackParamList } from '../types';
import { useAuth } from '../context/AuthContext';
import { useThemeMode } from '../context/ThemeContext';
import { AuthNavigator } from './AuthNavigator';
import { MainTabNavigator } from './MainTabNavigator';
import { ProfileSetupScreen } from '../screens/auth/ProfileSetupScreen';
import { LoadingState } from '../components/common/LoadingState';
import { VaccineDiseaseDetailsScreen } from '../screens/vaccine/VaccineDiseaseDetailsScreen';
import { UserGuideScreen } from '../screens/profile/UserGuideScreen';
import { ReportsScreen } from '../screens/reports/ReportsScreen';
import { VaccineScheduleScreen } from '../screens/vaccine/VaccineScheduleScreen';

export { navigationRef, navigate };

const Stack = createUniversalStackNavigator<RootStackParamList>();

// Giữ nguyên trạng thái màn hình / tab hiện tại khi đổi Dark Mode hoặc Chế độ người cao tuổi
let savedNavigationState: any = undefined;

export const RootNavigator = () => {
  const { isAuthenticated, isLoading, needsProfileSetup } = useAuth();
  const { isDarkMode, colors: themeColors } = useThemeMode();

  const useNativeDarkTheme = Platform.OS !== 'web' && isDarkMode;
  const navTheme = useNativeDarkTheme
    ? {
        ...DarkTheme,
        colors: {
          ...DarkTheme.colors,
          primary: themeColors.primary,
          background: themeColors.background,
          card: themeColors.surface,
          text: themeColors.textPrimary,
          border: themeColors.border,
        },
      }
    : {
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          primary: themeColors.primary,
          background: themeColors.background,
          card: themeColors.surface,
          text: themeColors.textPrimary,
          border: themeColors.border,
        },
      };

  if (isLoading) {
    return <LoadingState message="Đang kiểm tra trạng thái đăng nhập..." />;
  }

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      initialState={isAuthenticated && !needsProfileSetup ? savedNavigationState : undefined}
      onStateChange={(state) => {
        if (isAuthenticated && !needsProfileSetup) {
          savedNavigationState = state;
        }
      }}
    >
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!isAuthenticated ? (
          <Stack.Screen name="Auth" component={AuthNavigator} />
        ) : needsProfileSetup ? (
          <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
        ) : (
          <Stack.Screen name="Main" component={MainTabNavigator} />
        )}
        {isAuthenticated && !needsProfileSetup && (
          <>
            <Stack.Screen name="VaccineDiseaseDetails" component={VaccineDiseaseDetailsScreen} />
            <Stack.Screen name="UserGuide" component={UserGuideScreen} />
            <Stack.Screen name="Reports" component={ReportsScreen} />
            <Stack.Screen name="VaccineSchedule" component={VaccineScheduleScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};
