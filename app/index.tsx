import { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../hooks/useStore';

const { width } = Dimensions.get('window');

export default function Index() {
  const user = useStore((s) => s.user);
  const latestUserRef = useRef(user);

  const lineAnim = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.6)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(1)).current;
  const fadeOut = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    latestUserRef.current = user;
  }, [user]);

  useEffect(() => {
    let navigated = false;
    const goNext = () => {
      if (navigated) return;
      navigated = true;
      router.replace(latestUserRef.current ? '/drive' : '/auth/login');
    };
    const fallbackTimer = setTimeout(goNext, 1800);
    const animation = Animated.sequence([
      Animated.timing(lineAnim, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.ease),
        useNativeDriver: false,
      }),

      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 6,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]),

      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }),

      Animated.loop(
        Animated.sequence([
          Animated.timing(glowPulse, {
            toValue: 1.12,
            duration: 180,
            useNativeDriver: true,
          }),
          Animated.timing(glowPulse, {
            toValue: 1,
            duration: 180,
            useNativeDriver: true,
          }),
        ]),
        { iterations: 1 }
      ),

      Animated.timing(fadeOut, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]);

    animation.start(goNext);

    return () => {
      clearTimeout(fallbackTimer);
      animation.stop();
    };
  }, []);

  const routeWidth = lineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, width * 0.65],
  });

  return (
    <Animated.View style={[styles.container, { opacity: fadeOut }]}>
      <Animated.View style={[styles.routeLine, { width: routeWidth }]} />

      <Animated.View
        style={[
          styles.logoWrap,
          {
            opacity: logoOpacity,
            transform: [
              { scale: logoScale },
              { scale: glowPulse },
            ],
          },
        ]}
      >
        <Ionicons name="navigate" size={48} color="#000" />
      </Animated.View>

      <Animated.Text style={[styles.title, { opacity: textOpacity }]}>
        ZEN DRIVING
      </Animated.Text>

      <Animated.Text style={[styles.subtitle, { opacity: textOpacity }]}>
        DRIVE SAFE • DRIVE SMART
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#050505',
    alignItems: 'center',
    justifyContent: 'center',
  },

  routeLine: {
    position: 'absolute',
    height: 4,
    backgroundColor: '#00E676',
    borderRadius: 2,
    top: '42%',
  },

  logoWrap: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#00E676',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00E676',
    shadowOpacity: 0.7,
    shadowRadius: 20,
    elevation: 18,
    marginBottom: 28,
  },

  title: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 3,
  },

  subtitle: {
    marginTop: 10,
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    letterSpacing: 2,
    fontWeight: '600',
  },
});
