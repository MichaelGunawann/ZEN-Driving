import { useEffect, useRef, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import '../constants/i18n';
import { onAuthChange, getProfile } from '../services/firebase';
import { useStore, normalizeUser } from '../hooks/useStore';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { DEMO_DATA_VERSION, seedDemoData, withDemoData } from '../services/demoData';
import { scheduleDailyNoonNewsNotification } from '../services/newsNotifications';

const AUTH_STARTUP_TIMEOUT_MS = 5000;

function getFallbackProfile(firebaseUser: any) {
  const email = firebaseUser?.email ?? '';
  return normalizeUser({
    uid: firebaseUser?.uid ?? '',
    name: firebaseUser?.displayName || email.split('@')[0] || 'Driver',
    driverID: '',
    email,
    photoURL: firebaseUser?.photoURL ?? undefined,
  });
}

function AppContent() {
  const user = useStore((s) => s.user);
  const language = useStore((s) => s.language);
  const setUser = useStore((s) => s.setUser);
  const [ready, setReady] = useState(false);
  const { isDark } = useTheme();
  const seededDemoUidRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    let settled = false;
    const startupTimeout = setTimeout(() => {
      if (!settled && mounted) {
        setUser(null);
        setReady(true);
      }
    }, AUTH_STARTUP_TIMEOUT_MS);

    // onAuthStateChanged fires immediately with the persisted user (or null).
    // Firebase Auth persists login automatically on React Native via AsyncStorage.
    // We must NOT call setReady(true) until this first callback fires,
    // otherwise the splash hides before we know if the user is logged in,
    // causing a flash of the login screen for already-authenticated users.
    const unsub = onAuthChange(async (firebaseUser: any) => {
      settled = true;
      clearTimeout(startupTimeout);
      try {
        if (firebaseUser) {
          setUser(getFallbackProfile(firebaseUser));
          if (mounted) setReady(true);

          getProfile(firebaseUser.uid)
            .then((raw) => {
              if (!mounted) return;
              if (raw) {
                const normalized = normalizeUser(raw);
                setUser(normalized);
                if (normalized.demoDataVersion !== DEMO_DATA_VERSION && seededDemoUidRef.current !== normalized.uid) {
                  seededDemoUidRef.current = normalized.uid;
                  seedDemoData(normalized)
                    .then((demoUser) => {
                      if (mounted) setUser(demoUser);
                    })
                    .catch(() => {
                      if (mounted) setUser(withDemoData(normalized));
                    });
                }
              }
            })
            .catch((e) => console.warn('[_layout] background profile refresh failed:', e));
        } else {
          setUser(null);
        }
      } catch (e) {
        console.error('[_layout] onAuthChange error:', e);
        if (firebaseUser) {
          setUser(getFallbackProfile(firebaseUser));
        } else {
          setUser(null);
        }
      } finally {
        if (mounted) setReady(true);
      }
    });

    return () => {
      mounted = false;
      clearTimeout(startupTimeout);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!ready || !user?.uid) return undefined;
    return scheduleDailyNoonNewsNotification(language === 'id' ? 'id' : 'en');
  }, [language, ready, user?.uid]);

  if (!ready) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="auth/login" />
        <Stack.Screen name="auth/register" />
        <Stack.Screen name="add-friend" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="drive" options={{ gestureEnabled: false }} />
        <Stack.Screen name="settings" />
        <Stack.Screen name="emergency" />
        <Stack.Screen name="safety/vehicle" />
        <Stack.Screen name="safety/driver" />
      </Stack>
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}
