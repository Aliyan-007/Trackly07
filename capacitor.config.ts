import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Trackly is packaged as a local web build. The Android shell never proxies or
 * embeds a backend secret; Supabase and Netlify remain the only data services.
 */
const config: CapacitorConfig = {
  appId: 'app.trackly.android',
  appName: 'Trackly',
  webDir: 'dist',
  server: {
    // An HTTPS local scheme keeps secure WebView APIs and PDF workers available.
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      // Keep native branding visible until AuthProvider finishes real initialization.
      launchShowDuration: 0,
      launchAutoHide: false,
      launchFadeOutDuration: 0,
      backgroundColor: '#101216',
      androidSplashResourceName: 'splash_black',
      androidScaleType: 'CENTER',
      showSpinner: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#101216',
      overlaysWebView: false,
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
    App: {
      // Trackly handles back navigation explicitly so dialogs and routes behave
      // consistently instead of unexpectedly leaving the app.
      disableBackButtonHandler: false,
    },
  },
};

export default config;
