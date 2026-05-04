// app/(tabs)/home.tsx
import { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Modal, Alert, Linking,
} from 'react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import i18n from '../../constants/i18n';
import { useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import { getWeather, WeatherData } from '../../services/weather';
import { Spacing, Radius, Shadow, Typography } from '../../constants/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

function ReadinessModal({
  visible, onConfirm, onCancel,
}: { visible: boolean; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [checks, setChecks] = useState({ feeling: false, vehicle: false, route: false });
  const allChecked = checks.feeling && checks.vehicle && checks.route;

  const Toggle = ({ k, label }: { k: keyof typeof checks; label: string }) => (
    <TouchableOpacity
      style={styles.checkRow}
      onPress={() => setChecks((prev) => ({ ...prev, [k]: !prev[k] }))}
    >
      <View style={[
        styles.checkbox,
        { borderColor: colors.border },
        checks[k] && { backgroundColor: colors.primary, borderColor: colors.primary },
      ]}>
        {checks[k] && <Ionicons name="checkmark" size={14} color={colors.textOnPrimary} />}
      </View>
      <Text style={[styles.checkLabel, { color: colors.textPrimary }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.modalOverlay}>
        <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated }]}>
          <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{t('readyToGo')}</Text>
          <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>{t('readySubtitle')}</Text>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Toggle k="feeling" label={t('feelingOk')} />
          <Toggle k="vehicle" label={t('vehicleOk')} />
          <Toggle k="route" label={t('routeKnown')} />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <TouchableOpacity
            style={[styles.modalBtn, { backgroundColor: colors.primary }, !allChecked && styles.modalBtnDisabled]}
            onPress={onConfirm}
            disabled={!allChecked}
          >
            <Text style={[styles.modalBtnText, { color: colors.textOnPrimary }]}>{t('yesProceed')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.modalBtnOutline, { borderColor: colors.border }]} onPress={onCancel}>
            <Text style={[styles.modalBtnOutlineText, { color: colors.textSecondary }]}>{t('noCancel')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function EmergencyFAB() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const contacts = useStore((s) => s.emergencyContacts);
  const [open, setOpen] = useState(false);

  const callContact = (phone: string) => {
    Linking.openURL(`tel:${phone}`);
    setOpen(false);
  };

  if (contacts.length === 0) return null;

  return (
    <>
      <TouchableOpacity style={[styles.fab, { backgroundColor: colors.danger }]} onPress={() => setOpen(true)}>
        <Ionicons name="call" size={22} color="#fff" />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="slide">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setOpen(false)}>
          <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated, paddingBottom: Spacing.xxl }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{t('emergencyTitle')}</Text>
            {contacts.map((c) => (
              <TouchableOpacity
                key={c.id}
                style={[styles.emergencyContactRow, { borderBottomColor: colors.border }]}
                onPress={() => callContact(c.phone)}
              >
                <View style={[styles.emergencyAvatar, { backgroundColor: colors.dangerLight }]}>
                  <Text style={[styles.emergencyAvatarText, { color: colors.danger }]}>
                    {c.name[0].toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.emergencyName, { color: colors.textPrimary }]}>{c.name}</Text>
                  <Text style={[styles.emergencyPhone, { color: colors.textSecondary }]}>{c.phone}</Text>
                </View>
                <View style={[styles.callBtn, { backgroundColor: colors.danger }]}>
                  <Ionicons name="call" size={18} color="#fff" />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

export default function HomeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const user = useStore((s) => s.user);
  const language = useStore((s) => s.language);
  const setLanguage = useStore((s) => s.setLanguage);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [showReadiness, setShowReadiness] = useState(false);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const loc = await Location.getCurrentPositionAsync({});
      const w = await getWeather(loc.coords.latitude, loc.coords.longitude);
      setWeather(w);
    })();
  }, []);

  const toggleLanguage = () => {
    const next = language === 'en' ? 'id' : 'en';
    setLanguage(next);
    i18n.changeLanguage(next);
  };

  const menuItems = [
    { icon: 'navigate',      label: t('navigation'),        route: '/drive',              color: colors.info },
    { icon: 'trophy',        label: t('leaderboard'),       route: '/(tabs)/leaderboard', color: '#FFD700' },
    { icon: 'car-sport',     label: t('vehicleCheck'),      route: '/safety/vehicle',     color: colors.warning },
    { icon: 'person-circle', label: t('driverCheck'),       route: '/safety/driver',      color: colors.warning },
    { icon: 'call',          label: t('emergencyContacts'), route: '/emergency',          color: colors.danger },
    { icon: 'document-text', label: t('etle'),              route: null,                  color: colors.textSecondary },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: colors.textPrimary }]}>
              {t('greeting')}, {user?.name ?? 'Driver'} 👋
            </Text>
            <Text style={[styles.driverID, { color: colors.textMuted }]}>
              {'ID: '}{user?.driverID ?? '—'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.langBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={toggleLanguage}
          >
            <Text style={[styles.langText, { color: colors.primary }]}>{language.toUpperCase()}</Text>
          </TouchableOpacity>
        </View>

        {/* Score + Weather row */}
        <View style={styles.row}>
          <View style={[styles.card, styles.scoreCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.scoreNumber, { color: colors.primary }]}>{user?.totalScore ?? 0}</Text>
            <Text style={[styles.scoreLabel, { color: colors.textSecondary }]}>{t('points')}</Text>
            <Text style={[styles.scoreTrips, { color: colors.textMuted }]}>{user?.totalTrips ?? 0}{' trips'}</Text>
          </View>

          <View style={[styles.card, styles.weatherCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {weather ? (
              <>
                <Text style={styles.weatherIcon}>{weather.icon}</Text>
                <Text style={[styles.weatherTemp, { color: colors.textPrimary }]}>{weather.temperature}{'°C'}</Text>
                <Text style={[styles.weatherDesc, { color: colors.textSecondary }]}>{weather.description}</Text>
                <Text style={[
                  styles.weatherSafe,
                  { color: weather.isGoodToDrive ? colors.primary : colors.danger },
                ]}>
                  {weather.isGoodToDrive ? '✓ Good to drive' : '⚠ Drive carefully'}
                </Text>
              </>
            ) : (
              <Text style={[styles.weatherDesc, { color: colors.textSecondary }]}>{'Loading weather...'}</Text>
            )}
          </View>
        </View>

        {/* Start Drive CTA */}
        <TouchableOpacity
          style={[styles.startBtn, { backgroundColor: colors.primary }, Shadow.green]}
          onPress={() => setShowReadiness(true)}
        >
          <Ionicons name="play-circle" size={28} color={colors.textOnPrimary} />
          <Text style={[styles.startBtnText, { color: colors.textOnPrimary }]}>{t('startDrive')}</Text>
        </TouchableOpacity>

        {/* Menu grid */}
        <View style={styles.grid}>
          {menuItems.map((item) => (
            <TouchableOpacity
              key={item.label}
              style={[styles.gridItem, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => item.route && router.push(item.route as any)}
            >
              <View style={[styles.gridIcon, { backgroundColor: item.color + '22' }]}>
                <Ionicons name={item.icon as any} size={24} color={item.color} />
              </View>
              <Text style={[styles.gridLabel, { color: colors.textSecondary }]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      <ReadinessModal
        visible={showReadiness}
        onConfirm={() => { setShowReadiness(false); router.push('/drive'); }}
        onCancel={() => setShowReadiness(false)}
      />
      <EmergencyFAB />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.md,
  },
  greeting: { fontSize: Typography.lg, fontWeight: '700' },
  driverID: { fontSize: Typography.sm, marginTop: 2 },
  langBtn: {
    borderRadius: Radius.sm, paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs, borderWidth: 1,
  },
  langText: { fontWeight: '700', fontSize: Typography.sm },

  row: {
    flexDirection: 'row', gap: Spacing.md,
    paddingHorizontal: Spacing.xl, marginBottom: Spacing.lg,
  },
  card: {
    flex: 1, borderRadius: Radius.lg, padding: Spacing.lg,
    borderWidth: 1,
  },
  scoreCard: { alignItems: 'center', justifyContent: 'center' },
  scoreNumber: { fontSize: Typography.xxxl, fontWeight: '900' },
  scoreLabel: { fontSize: Typography.sm, marginTop: -2 },
  scoreTrips: { fontSize: Typography.xs, marginTop: 4 },
  weatherCard: { alignItems: 'flex-start' },
  weatherIcon: { fontSize: 28 },
  weatherTemp: { fontSize: Typography.xxl, fontWeight: '700', marginTop: 4 },
  weatherDesc: { fontSize: Typography.sm, marginTop: 2 },
  weatherSafe: { fontSize: Typography.xs, fontWeight: '600', marginTop: 6 },

  startBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: Radius.lg, marginHorizontal: Spacing.xl, marginBottom: Spacing.xl,
    paddingVertical: Spacing.lg, gap: Spacing.sm,
  },
  startBtnText: { fontSize: Typography.lg, fontWeight: '800', letterSpacing: 1 },

  grid: {
    flexDirection: 'row', flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg, gap: Spacing.md,
  },
  gridItem: {
    width: '30%', borderRadius: Radius.md, padding: Spacing.md,
    alignItems: 'center', borderWidth: 1,
  },
  gridIcon: {
    width: 48, height: 48, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.sm,
  },
  gridLabel: { fontSize: Typography.xs, textAlign: 'center', fontWeight: '500' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: {
    borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    padding: Spacing.xl, paddingBottom: Spacing.xxxl,
  },
  modalTitle: { fontSize: Typography.xl, fontWeight: '800', marginBottom: Spacing.xs },
  modalSubtitle: { fontSize: Typography.sm, marginBottom: Spacing.lg },
  divider: { height: 1, marginVertical: Spacing.md },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  checkbox: {
    width: 22, height: 22, borderRadius: 6,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center',
  },
  checkLabel: { flex: 1, fontSize: Typography.md },
  modalBtn: { borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center', marginBottom: Spacing.sm },
  modalBtnDisabled: { opacity: 0.4 },
  modalBtnText: { fontWeight: '800', fontSize: Typography.md },
  modalBtnOutline: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center' },
  modalBtnOutlineText: { fontSize: Typography.md },

  fab: {
    position: 'absolute', bottom: Spacing.xl, right: Spacing.xl,
    width: 56, height: 56, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center', ...Shadow.card,
  },
  emergencyContactRow: {
    flexDirection: 'row', alignItems: 'center',
    gap: Spacing.md, paddingVertical: Spacing.md, borderBottomWidth: 1,
  },
  emergencyAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  emergencyAvatarText: { fontWeight: '700', fontSize: Typography.lg },
  emergencyName: { fontSize: Typography.md, fontWeight: '600' },
  emergencyPhone: { fontSize: Typography.sm, marginTop: 2 },
  callBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});