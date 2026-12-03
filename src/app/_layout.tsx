import '@/styles/css';
import '@/lib/i18n';
import { APIProvider } from '@/api/common/api-provider';
import { ErrorBoundary } from '@/components/error-boundary';
import { Icon } from '@/components/icon';
import { FlexGestureHandlerRootView } from '@/components/native-styled';
import { SafeAreaView } from '@/components/safe-area-view';
import { PrivacyShield } from '@/components/security/PrivacyShield';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';
import { MigrationOverlay } from '@/components/migration-overlay';
import { useThemeConfig } from '@/lib/hooks';
import { useActiveDownloadsStore, useDownloadedStore } from '@/lib/stores';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Appearance, Pressable, View, useColorScheme as useRNColorScheme } from 'react-native';
import FlashMessage from 'react-native-flash-message';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Compact, themed header with just a back chevron and no title, used by the
 * detail screens (watch / user / tag) whose body already shows a large title.
 * Shorter than the default native bar and uses the app background so it matches
 * light/dark mode. The SafeAreaView top edge fills behind the status bar so it
 * never overlaps it.
 */
function BackHeader({ onBack }: { onBack: () => void }) {
  return (
    <SafeAreaView edges={['top']} className="bg-background">
      <View className="h-9 flex-row items-center">
        <Pressable hitSlop={12} className="px-2" onPress={onBack} accessibilityLabel="Back">
          <Icon name="chevron-back" size={26} color="#fb7185" />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/**
 * Global mount for `showMessage()` (update checks, download notifications,
 * domain switch). Without a <FlashMessage /> in the tree those toasts are
 * silently dropped. Must live inside SafeAreaProvider; `statusBarHeight`
 * keeps top-positioned messages below the status bar.
 */
function GlobalFlashMessage() {
  const insets = useSafeAreaInsets();
  return <FlashMessage position="top" statusBarHeight={insets.top} />;
}

export default function RootLayout() {
  const [theme] = useThemeConfig();
  const systemScheme = useRNColorScheme();
  // Resolve to a concrete 'light' | 'dark'. Both GluestackUIProvider (via its
  // `mode` prop) and NativeWind (via Appearance.getColorScheme()) must agree, so
  // drive Appearance from this single resolved value. Do NOT pass 'unspecified'
  // here: that makes getColorScheme() return null, which NativeWind treats as
  // light — desyncing it from gluestack (white screens under dark mode).
  const resolvedMode: 'light' | 'dark' =
    theme === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : theme;
  const hydrate = useDownloadedStore((s) => s.hydrate);

  useEffect(() => {
    Appearance.setColorScheme(resolvedMode);
  }, [resolvedMode]);

  useEffect(() => {
    // Tasks persisted as in-flight died with the previous process — mark them
    // retryable before the orphan cleanup in `hydrate` (it spares their partial
    // files, the resume points). App start only: a live download must never be
    // mistaken for an interrupted one.
    useActiveDownloadsStore.getState().restoreInterrupted();
    void hydrate();
    SplashScreen.hideAsync().catch(() => {});
  }, [hydrate]);

  return (
    <FlexGestureHandlerRootView className="flex-1">
      <SafeAreaProvider>
        <BottomSheetModalProvider>
          <GluestackUIProvider mode={resolvedMode}>
            <ErrorBoundary>
              <PrivacyShield>
                <APIProvider>
                  <StatusBar style="auto" />
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: 'transparent' },
                    }}
                  >
                    <Stack.Screen name="(app)" />
                    <Stack.Screen
                      name="watch/[id]"
                      options={{
                        headerShown: true,
                        title: '',
                        header: ({ navigation }) => (
                          <BackHeader onBack={() => navigation.goBack()} />
                        ),
                      }}
                    />
                    <Stack.Screen
                      name="user/[id]"
                      options={{
                        headerShown: true,
                        title: '',
                        header: ({ navigation }) => (
                          <BackHeader onBack={() => navigation.goBack()} />
                        ),
                      }}
                    />
                    <Stack.Screen
                      name="tag/[name]"
                      options={{
                        headerShown: true,
                        title: '',
                        header: ({ navigation }) => (
                          <BackHeader onBack={() => navigation.goBack()} />
                        ),
                      }}
                    />
                    <Stack.Screen
                      name="logs"
                      options={{
                        headerShown: true,
                        title: '',
                        header: ({ navigation }) => (
                          <BackHeader onBack={() => navigation.goBack()} />
                        ),
                      }}
                    />
                  </Stack>
                  <MigrationOverlay />
                </APIProvider>
              </PrivacyShield>
            </ErrorBoundary>
          </GluestackUIProvider>
        </BottomSheetModalProvider>
        <GlobalFlashMessage />
      </SafeAreaProvider>
    </FlexGestureHandlerRootView>
  );
}
