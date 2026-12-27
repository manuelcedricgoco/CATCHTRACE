import '@/ui/global.css';
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono/500Medium';
import { PublicSans_400Regular } from '@expo-google-fonts/public-sans/400Regular';
import { PublicSans_500Medium } from '@expo-google-fonts/public-sans/500Medium';
import { PublicSans_600SemiBold } from '@expo-google-fonts/public-sans/600SemiBold';
import { PublicSans_700Bold } from '@expo-google-fonts/public-sans/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Splash } from '@/features/shell/Splash';
import { keepAppOffline } from '@/platform/offline';
import { AppProvider, useApp } from '@/state/app';
import { FeedbackProvider } from '@/ui/Feedback';
import { color } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();
keepAppOffline();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ PublicSans_400Regular, PublicSans_500Medium, PublicSans_600SemiBold, PublicSans_700Bold, IBMPlexMono_500Medium });
  return (
    <AppProvider>
      <StatusBar style="light" />
      {/* Missing fonts are not a reason to keep people out. The system font is used instead. */}
      <Root fontsReady={fontsLoaded || fontError !== null} />
    </AppProvider>
  );
}

function Root({ fontsReady }: { fontsReady: boolean }) {
  const { boot, session } = useApp();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    void SplashScreen.hideAsync();
    const timer = setTimeout(() => setShown(true), 900);
    return () => clearTimeout(timer);
  }, []);

  if (boot.step !== 'ready' || !fontsReady || !shown) return <Splash boot={boot} />;
  return (
    <FeedbackProvider>
      <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: color.background } }}>
        <Stack.Protected guard={session !== null}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={session === null}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </FeedbackProvider>
  );
}
