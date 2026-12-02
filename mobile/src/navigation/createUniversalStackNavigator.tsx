import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import {
  createNavigatorFactory,
  StackRouter,
  useNavigationBuilder,
  type ParamListBase,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ErrorBoundary } from '../components/common/ErrorBoundary';

function WebStackView({ state, descriptors }: any) {
  return (
    <View style={styles.container}>
      {state.routes.map((route: any, index: number) => {
        const isFocused = state.index === index;
        const descriptor = descriptors[route.key];
        if (!descriptor) return null;
        return (
          <View
            key={route.key}
            style={[
              StyleSheet.absoluteFill,
              { display: isFocused ? 'flex' : 'none' },
            ]}
          >
            <ErrorBoundary fallbackTitle={`Lỗi tải màn hình (${route.name})`}>
              {descriptor.render()}
            </ErrorBoundary>
          </View>
        );
      })}
    </View>
  );
}

function WebStackNavigator({
  id,
  initialRouteName,
  children,
  layout,
  screenOptions,
  screenListeners,
}: any) {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, {
    id,
    initialRouteName,
    children,
    layout,
    screenOptions,
    screenListeners,
  }) as any;

  return (
    <NavigationContent>
      <WebStackView state={state} descriptors={descriptors} />
    </NavigationContent>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
});

export function createUniversalStackNavigator<ParamList extends ParamListBase>() {
  if (Platform.OS === 'web') {
    return (createNavigatorFactory(WebStackNavigator) as any)() as ReturnType<
      typeof createNativeStackNavigator<ParamList>
    >;
  }
  return createNativeStackNavigator<ParamList>();
}
