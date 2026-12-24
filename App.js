import * as React from 'react';
import { StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { func } from './src/constants';
import { LawaihProvider } from './src/context/LawaihContext';
import { AppShell } from './src/components/AppShell';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { initOpsEdgeBridge } from './src/lib/opsBridge';

export default function App() {
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    // Non-blocking edge control plane bootstrap (state, hotfixes, badges, discovery)
    initOpsEdgeBridge().catch(() => undefined);
    async function prepare() {
      try {
        await SplashScreen.preventAutoHideAsync();
        await func.loadAssetsAsync();
      } catch {
        // continue gracefully
      } finally {
        setIsLoading(false);
      }
    }
    prepare();
  }, []);

  React.useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync().catch((err) => {
        console.warn('[App] SplashScreen.hideAsync warning:', err);
      });
    }
  }, [isLoading]);

  if (isLoading) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <LawaihProvider>
          <StatusBar barStyle="light-content" backgroundColor="#000000" />
          <AppShell />
        </LawaihProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
