import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.epubstudio.app',
  appName: 'EPUB Studio',
  webDir: 'dist',
  android: {
    backgroundColor: '#0b0d12',
    allowMixedContent: false,
    webContentsDebuggingEnabled: true,
  },
  ios: {
    contentInset: 'never',
  },
};

export default config;
