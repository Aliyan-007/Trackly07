/*
 * Capacitor injects WEBVIEW_SERVER_URL before application scripts on Android.
 * Some WebViews do not expose androidBridge to the page even though the local
 * shell is running. Set Capacitor's custom-platform hint before @capacitor/core
 * and its plugin proxies are initialized. This is a classic, same-origin script
 * so the existing Netlify script-src 'self' policy remains intact.
 */
(() => {
  const root = typeof window === 'undefined' ? globalThis : window;
  if (!root || root.CapacitorCustomPlatform) return;

  const hasAndroidBridge = Boolean(root.androidBridge);
  const hasIosBridge = Boolean(
    root.webkit && root.webkit.messageHandlers && root.webkit.messageHandlers.bridge,
  );
  const hasNativeServer =
    typeof root.WEBVIEW_SERVER_URL === 'string' && root.WEBVIEW_SERVER_URL.length > 0;

  if (!hasAndroidBridge && !hasIosBridge && !hasNativeServer) return;
  root.CapacitorCustomPlatform = {
    name: hasIosBridge ? 'ios' : 'android',
    plugins: {},
  };
})();
