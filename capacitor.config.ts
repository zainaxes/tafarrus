import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.zainaxes.tafarrus',
  appName: 'Taffarus',
  webDir: 'dist',
  backgroundColor: '#F4F4F2',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: [
      'taffarus.com',
      'www.taffarus.com',
      'creator.taffarus.com',
      'creators.taffarus.com',
      '*.supabase.co',
      'archive.org',
      '*.archive.org',
    ],
  },
  android: {
    backgroundColor: '#F4F4F2',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    backgroundColor: '#F4F4F2',
    contentInset: 'automatic',
    allowsLinkPreview: false,
    scrollEnabled: true,
    preferredContentMode: 'recommended',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#F4F4F2',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#F4F4F2',
      overlaysWebView: false,
    },
    CapacitorUpdater: {
      autoUpdate: false,
    },
  },
};

export default config;
