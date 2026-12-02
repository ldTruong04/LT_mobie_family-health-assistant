// Polyfill ErrorUtils early to guard against runtime initialization race conditions in Expo Go
if (typeof (globalThis as any).ErrorUtils === 'undefined') {
  let _handler: any = null;
  const errorUtils = {
    setGlobalHandler: (fn: any) => { _handler = fn; },
    getGlobalHandler: () => _handler,
    reportError: (e: any) => { if (_handler) _handler(e, false); else console.error(e); },
    reportFatalError: (e: any) => { if (_handler) _handler(e, true); else console.error(e); },
    applyWithGuard: (fn: any, ctx: any, args: any) => {
      try { return fn.apply(ctx, args); }
      catch (e) { errorUtils.reportError(e); return null; }
    },
    applyWithGuardIfNeeded: (fn: any, ctx: any, args: any) => fn.apply(ctx, args),
    inGuard: () => false,
    guard: (fn: any) => fn,
  };
  (globalThis as any).ErrorUtils = errorUtils;
}

import { registerRootComponent } from 'expo';
import { Platform } from 'react-native';
import { enableScreens } from 'react-native-screens';

// Disable native screen primitives on Web to prevent [TypeError: Cannot read properties of undefined (reading '$$typeof')]
if (Platform.OS === 'web') {
  enableScreens(false);

  if (typeof window !== 'undefined') {
    window.addEventListener('unhandledrejection', (event) => {
      console.warn('Unhandled promise rejection caught:', event.reason);
      event.preventDefault();
    });

    window.addEventListener('error', (event) => {
      // Suppress browser extension injection errors like "reading 'Bare'"
      if (event.message && (event.message.includes('Bare') || event.message.includes('chrome-extension'))) {
        event.preventDefault();
      }
    });
  }
}

import { installGlobalThemePatch } from './src/utils/globalThemePatch';
installGlobalThemePatch();

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
