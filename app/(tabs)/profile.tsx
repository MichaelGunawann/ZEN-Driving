// app/(tabs)/profile.tsx
import { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  TextInput, Alert, ScrollView, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import i18n from '../../constants/i18n';
import { useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import { updateProfile, signOut } from '../../services/firebase';
import { Spacing, Radius, Typography, Shadow } from '../../constants/theme';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { colors, mode, setMode } = useTheme();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const language = useStore((s) => s.language);
  const setLanguage = useStore((s) => s.setLanguage);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [vehicle, setVehicle] = useState(user?.vehicle ?? '');
  const [saving, setSaving] = useState(false);

  const toggleLanguage = () => {
    const next = language === 'en' ? 'id' : 'en';
    setLanguage(next);
    i18n.changeLanguage(next);
  };

  const handleSave = async () => {
    if (!user || !name.trim()) return;
    setSaving(true);
    try {
      await updateProfile(user.uid, { name: name.trim(), vehicle: vehicle.trim() });
      setUser({ ...user, name: name.trim(), vehicle: vehicle.trim() });
      setEditing(false);
    } catch {
      Alert.alert('Error', 'Could not save profile. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out', style: 'destructive',
        onPress: async () => {
          await signOut();
          setUser(null);
          router.replace('/auth/login');
        },
      },
    ]);
  };

  const scoreColor =
    (user?.totalScore ?? 0) >= 500 ? colors.primary :
    (user?.totalScore ?? 0) >= 200 ? colors.warning : colors.textSecondary;

  const themeOptions = [
    { value: 'light' as const, icon: 'sunny' as const,          label: 'Light'  },
    { value: 'dark'  as const, icon: 'moon' as const,           label: 'Dark'   },
    { value: 'system'as const, icon: 'phone-portrait' as const, label: 'System' },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{t('profile')}</Text>
          <TouchableOpacity
            style={[styles.editBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => editing ? handleSave() : setEditing(true)}
            disabled={saving}
          >
            {saving
              ? <ActivityIndicator size="small" color={colors.primary} />
              : <Text style={[styles.editBtnText, { color: colors.primary }]}>{editing ? t('save') : 'Edit'}</Text>
            }
          </TouchableOpacity>
        </View>

        {/* Avatar */}
        <View style={styles.avatarSection}>
          <View style={[styles.avatar, { backgroundColor: colors.primary }, Shadow.green]}>
            <Text style={[styles.avatarText, { color: colors.textOnPrimary }]}>
              {(user?.name ?? 'D')[0].toUpperCase()}
            </Text>
          </View>
          {editing ? (
            <TextInput
              style={[styles.nameInput, { color: colors.textPrimary, borderBottomColor: colors.primary }]}
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor={colors.textMuted}
            />
          ) : (
            <Text style={[styles.nameText, { color: colors.textPrimary }]}>{user?.name ?? '—'}</Text>
          )}
          <Text style={[styles.emailText, { color: colors.textMuted }]}>{user?.email ?? ''}</Text>
        </View>

        {/* Driver ID card */}
        <View style={[styles.idCard, { backgroundColor: colors.surface, borderColor: colors.primary + '40' }, Shadow.card]}>
          <View style={styles.idCardTop}>
            <Text style={[styles.idCardBrand, { color: colors.primary }]}>{'ZEN Driving'}</Text>
            <Ionicons name="car-sport" size={20} color={colors.primary} />
          </View>
          <Text style={[styles.idLabel, { color: colors.textMuted }]}>{t('driverID')}</Text>
          <Text style={[styles.idValue, { color: colors.textPrimary }]}>{user?.driverID ?? '—'}</Text>
          <Text style={[styles.idHint, { color: colors.textMuted }]}>{'Share this ID so friends can find you'}</Text>
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          {[
            { value: user?.totalScore ?? 0, label: 'Total Points', color: scoreColor },
            { value: user?.totalTrips ?? 0, label: 'Total Trips', color: colors.textPrimary },
            {
              value: user?.totalTrips ? Math.round((user.totalScore ?? 0) / user.totalTrips) : 0,
              label: 'Avg Score', color: colors.textPrimary,
            },
          ].map((stat) => (
            <View key={stat.label} style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statValue, { color: stat.color }]}>{stat.value}</Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{stat.label}</Text>
            </View>
          ))}
        </View>

        {/* Settings */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{'Settings'}</Text>

          {/* Vehicle */}
          <View style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="car" size={20} color={colors.textSecondary} />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('vehicle')}</Text>
            {editing ? (
              <TextInput
                style={[styles.settingInput, { color: colors.textPrimary, borderBottomColor: colors.primary }]}
                value={vehicle}
                onChangeText={setVehicle}
                placeholder="e.g. Toyota Avanza"
                placeholderTextColor={colors.textMuted}
              />
            ) : (
              <Text style={[styles.settingValue, { color: colors.textSecondary }]}>
                {user?.vehicle || 'Not set'}
              </Text>
            )}
          </View>

          {/* Language */}
          <TouchableOpacity
            style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={toggleLanguage}
          >
            <Ionicons name="language" size={20} color={colors.textSecondary} />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{'Language'}</Text>
            <Text style={[styles.settingValue, { color: colors.textSecondary }]}>
              {language === 'en' ? 'English' : 'Indonesia'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          {/* Emergency Contacts */}
          <TouchableOpacity
            style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => router.push('/emergency')}
          >
            <Ionicons name="call" size={20} color={colors.danger} />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('emergencyContacts')}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          {/* ── Theme toggle ── */}
          <Text style={[styles.sectionTitle, { color: colors.textMuted, marginTop: Spacing.lg }]}>
            {'Appearance'}
          </Text>
          <View style={[styles.themeRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {themeOptions.map((opt) => {
              const active = mode === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.themeBtn,
                    active && { backgroundColor: colors.primary },
                  ]}
                  onPress={() => setMode(opt.value)}
                >
                  <Ionicons
                    name={opt.icon}
                    size={16}
                    color={active ? colors.textOnPrimary : colors.textMuted}
                  />
                  <Text style={[
                    styles.themeBtnLabel,
                    { color: active ? colors.textOnPrimary : colors.textMuted },
                  ]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Sign out */}
        <TouchableOpacity
          style={[styles.signOutBtn, { borderColor: colors.dangerLight }]}
          onPress={handleSignOut}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.danger} />
          <Text style={[styles.signOutText, { color: colors.danger }]}>{'Sign Out'}</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.md,
  },
  title: { fontSize: Typography.xxl, fontWeight: '800' },
  editBtn: {
    borderRadius: Radius.sm, paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs, borderWidth: 1,
  },
  editBtnText: { fontWeight: '700', fontSize: Typography.sm },

  avatarSection: { alignItems: 'center', paddingVertical: Spacing.xl, gap: Spacing.sm },
  avatar: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: Typography.display, fontWeight: '900' },
  nameText: { fontSize: Typography.xl, fontWeight: '800' },
  nameInput: {
    fontSize: Typography.xl, fontWeight: '800',
    borderBottomWidth: 2, paddingBottom: 4, minWidth: 160, textAlign: 'center',
  },
  emailText: { fontSize: Typography.sm },

  idCard: {
    marginHorizontal: Spacing.xl, marginBottom: Spacing.lg,
    borderRadius: Radius.xl, padding: Spacing.xl, borderWidth: 1,
  },
  idCardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.lg },
  idCardBrand: { fontSize: Typography.sm, fontWeight: '700', letterSpacing: 1 },
  idLabel: { fontSize: Typography.xs, textTransform: 'uppercase', letterSpacing: 1.5 },
  idValue: { fontSize: Typography.xxl, fontWeight: '900', letterSpacing: 2, marginTop: 4 },
  idHint: { fontSize: Typography.xs, marginTop: Spacing.sm },

  statsRow: {
    flexDirection: 'row', marginHorizontal: Spacing.xl,
    marginBottom: Spacing.xl, gap: Spacing.md,
  },
  statCard: {
    flex: 1, borderRadius: Radius.md, padding: Spacing.md,
    alignItems: 'center', borderWidth: 1,
  },
  statValue: { fontSize: Typography.xl, fontWeight: '900' },
  statLabel: { fontSize: 10, marginTop: 2, textAlign: 'center' },

  section: { marginHorizontal: Spacing.xl, marginBottom: Spacing.xl },
  sectionTitle: {
    fontSize: Typography.xs, fontWeight: '600',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.md,
  },
  settingRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderRadius: Radius.md, padding: Spacing.lg,
    marginBottom: Spacing.sm, borderWidth: 1,
  },
  settingLabel: { flex: 1, fontSize: Typography.md },
  settingValue: { fontSize: Typography.sm },
  settingInput: {
    flex: 1, fontSize: Typography.sm,
    textAlign: 'right', borderBottomWidth: 1,
  },

  // Theme toggle
  themeRow: {
    flexDirection: 'row', borderRadius: Radius.md,
    borderWidth: 1, padding: 4, gap: 4,
  },
  themeBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 6,
    paddingVertical: 10, borderRadius: Radius.sm,
  },
  themeBtnLabel: { fontSize: 12, fontWeight: '600' },

  signOutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, marginHorizontal: Spacing.xl,
    padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1,
  },
  signOutText: { fontWeight: '700', fontSize: Typography.md },
});