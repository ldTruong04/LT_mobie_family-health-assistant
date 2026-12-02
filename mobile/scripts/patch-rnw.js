const fs = require('fs');
const path = require('path');

// 1. Patch react-native-web prefixStyles
const prefixStylesPath = path.join(__dirname, '../node_modules/react-native-web/dist/modules/prefixStyles/index.js');
const compilerPath = path.join(__dirname, '../node_modules/react-native-web/dist/exports/StyleSheet/compiler/index.js');

if (fs.existsSync(prefixStylesPath)) {
  const content = `/**
 * Safe prefixStyles patch
 */
import createPrefixerRaw from 'inline-style-prefixer/lib/createPrefixer';
import staticDataRaw from './static';

var createPrefixer = typeof createPrefixerRaw === 'function'
  ? createPrefixerRaw
  : (createPrefixerRaw && typeof createPrefixerRaw.default === 'function'
      ? createPrefixerRaw.default
      : null);

var staticData = (staticDataRaw && staticDataRaw.default) ? staticDataRaw.default : staticDataRaw;

var prefixAll;
try {
  prefixAll = typeof createPrefixer === 'function' ? createPrefixer(staticData) : null;
} catch (e) {
  prefixAll = null;
}

var safePrefixAll = typeof prefixAll === 'function' ? prefixAll : function (style) { return style || {}; };
export default safePrefixAll;
`;
  fs.writeFileSync(prefixStylesPath, content, 'utf8');
}

if (fs.existsSync(compilerPath)) {
  let content = fs.readFileSync(compilerPath, 'utf8');
  if (!content.includes('prefixFn')) {
    content = content.replace(
      'var domStyle = prefixStyles(createReactDOMStyle(style));',
      `var prefixFn = typeof prefixStyles === 'function'
    ? prefixStyles
    : (prefixStyles && typeof prefixStyles.default === 'function' ? prefixStyles.default : function (s) { return s; });
  var domStyle = prefixFn(createReactDOMStyle(style)) || createReactDOMStyle(style);`
    );
    fs.writeFileSync(compilerPath, content, 'utf8');
  }
}

// 2. Create error-guard polyfill for Hermes / React Native
const errorGuardPolyfillPath = path.join(__dirname, '../node_modules/react-native/error-guard-polyfill.js');
const errorGuardContent = `(function(r) {
  if (r.ErrorUtils) return;
  var l = 0;
  var n = (typeof r.RN$useAlwaysAvailableJSErrorHandling === 'boolean' && r.RN$useAlwaysAvailableJSErrorHandling === true)
    ? r.RN$handleException
    : function(err, isFatal) {
        if (isFatal) {
          console.error(err);
        } else {
          console.warn(err);
        }
      };
  var a = {
    setGlobalHandler: function(handler) {
      n = handler;
    },
    getGlobalHandler: function() {
      return n;
    },
    reportError: function(err) {
      if (n) {
        n(err, false);
      } else {
        console.warn(err);
      }
    },
    reportFatalError: function(err) {
      if (n) {
        n(err, true);
      } else {
        console.error(err);
      }
    },
    applyWithGuard: function(fn, ctx, args) {
      try {
        l++;
        return fn.apply(ctx, args);
      } catch (err) {
        a.reportError(err);
      } finally {
        l--;
      }
      return null;
    },
    applyWithGuardIfNeeded: function(fn, ctx, args) {
      if (a.inGuard()) {
        return fn.apply(ctx, args);
      } else {
        return a.applyWithGuard(fn, ctx, args);
      }
    },
    inGuard: function() {
      return !!l;
    },
    guard: function(fn, name, ctx) {
      if (typeof fn !== 'function') {
        return null;
      }
      return function() {
        var args = [];
        for (var i = 0; i < arguments.length; i++) {
          args[i] = arguments[i];
        }
        return a.applyWithGuard(fn, ctx != null ? ctx : this, args);
      };
    }
  };
  r.ErrorUtils = a;
  if (typeof globalThis !== 'undefined') {
    globalThis.ErrorUtils = a;
  }
  if (typeof global !== 'undefined') {
    global.ErrorUtils = a;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : (typeof window !== 'undefined' ? window : this)));
`;
fs.writeFileSync(errorGuardPolyfillPath, errorGuardContent, 'utf8');

// 3. Patch react-native rn-get-polyfills
const rnPolyfillsPath = path.join(__dirname, '../node_modules/react-native/rn-get-polyfills.js');
const polyfillsExportContent = `'use strict';
const path = require('path');
module.exports = function () {
  return [path.resolve(__dirname, 'error-guard-polyfill.js')];
};
`;
fs.writeFileSync(rnPolyfillsPath, polyfillsExportContent, 'utf8');

// 4. Update react-native/package.json exports
const rnPkgPath = path.join(__dirname, '../node_modules/react-native/package.json');
if (fs.existsSync(rnPkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(rnPkgPath, 'utf8'));
    let changed = false;
    if (pkg.exports && !pkg.exports['./rn-get-polyfills']) {
      pkg.exports['./rn-get-polyfills'] = './rn-get-polyfills.js';
      changed = true;
    }
    if (pkg.exports && !pkg.exports['./error-guard-polyfill']) {
      pkg.exports['./error-guard-polyfill'] = './error-guard-polyfill.js';
      changed = true;
    }
    if (changed) {
      fs.writeFileSync(rnPkgPath, JSON.stringify(pkg, null, 2), 'utf8');
    }
  } catch (e) {}
}

// 5. Patch react-native ErrorUtils.js fallback
const errorUtilsModulePath = path.join(__dirname, '../node_modules/react-native/Libraries/vendor/core/ErrorUtils.js');
if (fs.existsSync(errorUtilsModulePath)) {
  let content = fs.readFileSync(errorUtilsModulePath, 'utf8');
  if (!content.includes('!global.ErrorUtils')) {
    content = content.replace(
      'export default global.ErrorUtils as ErrorUtils;',
      `if (!global.ErrorUtils) {
  let _handler = null;
  let inGuardCount = 0;
  global.ErrorUtils = {
    setGlobalHandler(fun) { _handler = fun; },
    getGlobalHandler() { return _handler; },
    reportError(error) { if (_handler) _handler(error, false); else console.error(error); },
    reportFatalError(error) { if (_handler) _handler(error, true); else console.error(error); },
    applyWithGuard(fun, context, args) {
      try { inGuardCount++; return fun.apply(context, args); }
      catch (e) { global.ErrorUtils.reportError(e); }
      finally { inGuardCount--; }
      return null;
    },
    applyWithGuardIfNeeded(fun, context, args) {
      return global.ErrorUtils.inGuard() ? fun.apply(context, args) : global.ErrorUtils.applyWithGuard(fun, context, args);
    },
    inGuard() { return inGuardCount > 0; },
    guard(fun, name, context) {
      if (typeof fun !== 'function') return null;
      return function (...args) { return global.ErrorUtils.applyWithGuard(fun, context !== undefined ? context : this, args); };
    },
  };
}
if (typeof globalThis !== 'undefined' && !globalThis.ErrorUtils) {
  globalThis.ErrorUtils = global.ErrorUtils;
}
export default (global.ErrorUtils || globalThis.ErrorUtils);`
    );
    fs.writeFileSync(errorUtilsModulePath, content, 'utf8');
  }
}

// 6. Patch expo/build/Expo.fx.js
const expoFxPath = path.join(__dirname, '../node_modules/expo/build/Expo.fx.js');
if (fs.existsSync(expoFxPath)) {
  let content = fs.readFileSync(expoFxPath, 'utf8');
  if (content.includes('const globalHandler = ErrorUtils.getGlobalHandler();')) {
    content = content.replace(
      `    const globalHandler = ErrorUtils.getGlobalHandler();
    ErrorUtils.setGlobalHandler(createErrorHandler(globalHandler));`,
      `    const errorUtils = typeof ErrorUtils !== 'undefined' ? ErrorUtils : (typeof global !== 'undefined' ? global.ErrorUtils : (typeof globalThis !== 'undefined' ? globalThis.ErrorUtils : undefined));
    if (errorUtils && typeof errorUtils.setGlobalHandler === 'function') {
        const globalHandler = typeof errorUtils.getGlobalHandler === 'function' ? errorUtils.getGlobalHandler() : undefined;
        errorUtils.setGlobalHandler(createErrorHandler(globalHandler));
    }`
    );
    fs.writeFileSync(expoFxPath, content, 'utf8');
  }
}

// 7. Patch @expo/metro-config
const metroConfigPath = path.join(__dirname, '../node_modules/@expo/metro-config/build/ExpoMetroConfig.js');
if (fs.existsSync(metroConfigPath)) {
  let metroContent = fs.readFileSync(metroConfigPath, 'utf8');
  if (
    metroContent.includes("return require(path_1.default.join(getReactNativeHostPath(projectRoot, platform), 'rn-get-polyfills'))();") &&
    !metroContent.includes("try { return require(path_1.default.join(getReactNativeHostPath(projectRoot, platform), 'rn-get-polyfills'))(); } catch (e) { return []; }")
  ) {
    metroContent = metroContent.replace(
      "return require(path_1.default.join(getReactNativeHostPath(projectRoot, platform), 'rn-get-polyfills'))();",
      "try { return require(path_1.default.join(getReactNativeHostPath(projectRoot, platform), 'rn-get-polyfills'))(); } catch (e) { return []; }"
    );
    fs.writeFileSync(metroConfigPath, metroContent, 'utf8');
  }
}

console.log('✅ All patches applied successfully');
