import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  Animated,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';

const { width } = Dimensions.get('window');

export type AlertType = 'overspeeding' | 'aggressive' | 'longDriving' | 'drowsy' | 'veryDrowsy' | 'emotional' | 'phoneFocus';

interface SafetyAlertModalProps {
  visible: boolean;
  type: AlertType;
  currentSpeed: number;
  speedLimit?: number;
  onDismiss: () => void;
}

const ALERT_CONFIG = {
  overspeeding: {
    icon: 'speedometer' as const,
    titleKey: 'alertOverspeedTitle',
    subtitleKey: 'reduceSpeedNow',
    leftLabelKey: 'speedLimit',
    rightLabelKey: 'currentSpeed',
    unit: 'km/h',
    color: '#DC2626',
    bgColor: '#FEF2F2',
    bgColorDark: '#3B0A0A',
  },
  aggressive: {
    icon: 'warning' as const,
    titleKey: 'alertAggressiveTitle',
    subtitleKey: 'driveSmoothlyNow',
    leftLabelKey: 'speedLimit',
    rightLabelKey: 'currentSpeed',
    unit: 'km/h',
    color: '#FF6B35',
    bgColor: '#FFF4EF',
    bgColorDark: '#2D1A0E',
  },
  longDriving: {
    icon: 'bed' as const,
    titleKey: 'alertLongDriveTitle',
    subtitleKey: 'takeBreakNow',
    leftLabelKey: 'restTarget',
    rightLabelKey: 'driveDuration',
    unit: 'min',
    color: '#2563EB',
    bgColor: '#EFF6FF',
    bgColorDark: '#111D33',
  },
  drowsy: {
    icon: 'cafe' as const,
    titleKey: 'alertDrowsyTitle',
    subtitleKey: 'alertDrowsyMessage',
    leftLabelKey: 'kssScale',
    rightLabelKey: 'currentKss',
    unit: '',
    color: '#F59E0B',
    bgColor: '#FFFBEB',
    bgColorDark: '#2A1A05',
  },
  veryDrowsy: {
    icon: 'bed' as const,
    titleKey: 'alertVeryDrowsyTitle',
    subtitleKey: 'alertVeryDrowsyMessage',
    leftLabelKey: 'kssScale',
    rightLabelKey: 'currentKss',
    unit: '',
    color: '#B91C1C',
    bgColor: '#FEF2F2',
    bgColorDark: '#3B0A0A',
  },
  emotional: {
    icon: 'heart-circle' as const,
    titleKey: 'alertEmotionalTitle',
    subtitleKey: 'alertEmotionalMessage',
    leftLabelKey: 'speedLimit',
    rightLabelKey: 'currentSpeed',
    unit: 'km/h',
    color: '#7C3AED',
    bgColor: '#F5F3FF',
    bgColorDark: '#1F123B',
  },
  phoneFocus: {
    icon: 'phone-portrait' as const,
    titleKey: 'alertPhoneFocusTitle',
    subtitleKey: 'alertPhoneFocusMessage',
    leftLabelKey: 'focusTarget',
    rightLabelKey: 'driveDuration',
    unit: 'min',
    color: '#0F766E',
    bgColor: '#ECFDF5',
    bgColorDark: '#052E2B',
  },
};

export default function SafetyAlertModal({
  visible,
  type,
  currentSpeed,
  speedLimit = 100,
  onDismiss,
}: SafetyAlertModalProps) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const config = ALERT_CONFIG[type];

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          tension: 100,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();

      // Pulse the icon
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      scaleAnim.setValue(0.8);
      opacityAnim.setValue(0);
      pulseAnim.setValue(1);
    }
  }, [visible]);

  const cardBg = isDark ? config.bgColorDark : config.bgColor;
  const overlayBg = isDark ? 'rgba(0,0,0,0.75)' : 'rgba(0,0,0,0.5)';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <TouchableOpacity
        style={[styles.overlay, { backgroundColor: overlayBg }]}
        activeOpacity={1}
        onPress={onDismiss}
      >
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: isDark ? '#1E1E1E' : '#FFFFFF',
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
              borderTopColor: config.color,
            },
          ]}
        >
          {/* Icon */}
          <Animated.View
            style={[
              styles.iconContainer,
              {
                backgroundColor: cardBg,
                transform: [{ scale: pulseAnim }],
              },
            ]}
          >
            <View style={[styles.iconInner, { backgroundColor: cardBg }]}>
              <Ionicons name={config.icon} size={48} color={config.color} />
              <View style={[styles.exclamationBadge, { backgroundColor: config.color }]}>
                <Text style={styles.exclamationText}>!</Text>
              </View>
            </View>
          </Animated.View>

          {/* Title */}
          <Text style={[styles.title, { color: config.color }]}>{t(config.titleKey)}</Text>

          {/* Speed Display */}
          <View style={[styles.speedRow, { borderColor: isDark ? '#333' : '#EBEBEB' }]}>
            <View style={styles.speedBox}>
              <Text style={[styles.speedLabel, { color: isDark ? '#888' : '#999' }]}>
                {t(config.leftLabelKey)}
              </Text>
              <View style={styles.speedValueRow}>
                <Text style={[styles.speedValue, { color: isDark ? '#FFF' : '#222' }]}>
                  {speedLimit}
                </Text>
                {!!config.unit && <Text style={[styles.speedUnit, { color: isDark ? '#888' : '#999' }]}>{config.unit}</Text>}
              </View>
            </View>

            <View style={[styles.speedDivider, { backgroundColor: isDark ? '#333' : '#EBEBEB' }]} />

            <View style={styles.speedBox}>
              <Text style={[styles.speedLabel, { color: isDark ? '#888' : '#999' }]}>
                {t(config.rightLabelKey)}
              </Text>
              <View style={styles.speedValueRow}>
                <Text style={[styles.speedValueCurrent, { color: config.color }]}>
                  {currentSpeed}
                </Text>
                {!!config.unit && <Text style={[styles.speedUnit, { color: config.color }]}>{config.unit}</Text>}
              </View>
            </View>
          </View>

          {/* Subtitle */}
          <Text style={[styles.subtitle, { color: config.color }]}>{t(config.subtitleKey)}</Text>

          {/* Dismiss Button */}
          <TouchableOpacity
            style={[styles.dismissBtn, { backgroundColor: config.color }]}
            onPress={onDismiss}
            activeOpacity={0.85}
          >
            <Text style={styles.dismissText}>{t('understand')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: width - 24,
    minHeight: 440,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderTopWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconInner: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  exclamationBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  exclamationText: {
    color: '#FFF',
    fontWeight: '900',
    fontSize: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 20,
    letterSpacing: 0.3,
  },
  speedRow: {
    flexDirection: 'row',
    width: '100%',
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
  },
  speedBox: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  speedLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  speedValueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  speedValue: {
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 36,
  },
  speedValueCurrent: {
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 36,
  },
  speedUnit: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
    marginLeft: 2,
  },
  speedDivider: {
    width: 1,
    marginVertical: 10,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  dismissBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  dismissText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
