import { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useStore } from '../hooks/useStore';
import { useTranslation } from 'react-i18next';

export default function LoadingScreen() {
  const { t } = useTranslation();
  const user = useStore((s) => s.user);
  const logoScale = useRef(new Animated.Value(0.6)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const taglineY = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    SplashScreen.hideAsync();
    Animated.sequence([
      Animated.parallel([
        Animated.spring(logoScale, { toValue: 1, tension: 60, friction: 8, useNativeDriver: true }),
        Animated.timing(logoOpacity, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(taglineOpacity, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(taglineY, { toValue: 0, duration: 500, useNativeDriver: true }),
      ]),
    ]).start();

    const timer = setTimeout(() => {
      if (user) { router.replace('/(tabs)/home'); }
      else { router.replace('/auth/login'); }
    }, 2400);
    return () => clearTimeout(timer);
  }, [user]);

  return (
    <View style={styles.container}>
      <View style={styles.glow} />
      <Animated.View style={[styles.logoContainer, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}>
        <Text style={styles.zen}>ZEN</Text>
        <Text style={styles.driving}>Driving</Text>
        <View style={styles.accent} />
      </Animated.View>
      <Animated.Text style={[styles.tagline, { opacity: taglineOpacity, transform: [{ translateY: taglineY }] }]}>
        {t('tagline')}
      </Animated.Text>
      <Text style={styles.version}>v1.0.0</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#00E676', alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: 'rgba(255,255,255,0.12)' },
  logoContainer: { alignItems: 'center' },
  zen: { fontSize: 72, fontWeight: '900', letterSpacing: 12, color: '#0A0A0A' },
  driving: { fontSize: 22, fontWeight: '300', letterSpacing: 8, color: '#0A0A0A', marginTop: -8 },
  accent: { width: 48, height: 3, backgroundColor: '#0A0A0A', borderRadius: 2, marginTop: 16, opacity: 0.4 },
  tagline: { marginTop: 40, fontSize: 13, color: '#0A0A0A', letterSpacing: 1.5, opacity: 0.7, textTransform: 'uppercase' },
  version: { position: 'absolute', bottom: 48, fontSize: 11, color: '#0A0A0A', opacity: 0.35, letterSpacing: 1 },
});
