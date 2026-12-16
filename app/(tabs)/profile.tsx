// app/(tabs)/profile.tsx — ALL ERRORS FIXED
// Fixes applied:
// 1. Removed `mode` and `setMode` from useTheme (they don't exist) → use `isDark` + `toggleTheme`
// 2. Removed `user?.vehicle` (old string field) → use `user?.vehicles` array
// 3. Removed `themeOptions` array with Light/Dark/System → replaced with simple Switch
// 4. Vehicle field is now read-only in this screen, links to /safety/vehicle for management

import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Switch,
  TextInput, Alert, ScrollView, ActivityIndicator,
  Modal, Linking, Image, NativeModules, Share, BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import i18n from '../../constants/i18n';
import { useStore, Vehicle } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import { updateProfile } from '../../services/firebase';
import { findVehiclePsiMatch } from '../../services/vehiclePsi';
import { getPublicAchievementBadges } from '../../services/achievements';
import { Spacing, Radius, Typography, Shadow } from '../../constants/theme';

const ZenDnd = NativeModules.ZenDnd as {
  copyText?: (text: string) => Promise<boolean>;
};

const VEHICLE_BRANDS = [
  'Toyota', 'Honda', 'Daihatsu', 'Suzuki', 'Mitsubishi', 'Nissan',
  'Hyundai', 'Kia', 'Mazda', 'Isuzu', 'DFSK', 'Ford', 'Wuling', 'Chery',
  'MG', 'BYD', 'Lexus', 'Mercedes-Benz', 'BMW', 'Volkswagen', 'Audi', 'Other',
];

type VehicleCategory = NonNullable<Vehicle['category']>;
type VehicleDateField = 'lastServiceAt' | 'lastOilChangeAt' | 'lastTirePressureCheckAt';

const VEHICLE_CATEGORIES: VehicleCategory[] = [
  'SUV', 'Sedan', 'Hatchback', 'MPV', 'Pickup', 'Van', 'Other',
];

const VEHICLE_DATE_FIELDS: { key: VehicleDateField; labelKey: string }[] = [
  { key: 'lastServiceAt', labelKey: 'lastService' },
  { key: 'lastOilChangeAt', labelKey: 'lastOilChange' },
  { key: 'lastTirePressureCheckAt', labelKey: 'lastTirePressureCheck' },
];

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function formatDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidDateInput(value: string) {
  if (!value.trim()) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && value === date.toISOString().slice(0, 10) && date <= new Date();
}

function normalizeDateInput(value: string) {
  if (!value.trim()) return undefined;
  if (isValidDateInput(value)) return value;
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime()) && parsed <= new Date()) return formatDateValue(parsed);
  return null;
}

function parsePsi(value: string) {
  if (!value.trim()) return undefined;
  const psi = Number(value);
  if (!Number.isFinite(psi) || psi < 20 || psi > 55) return null;
  return Math.round(psi);
}

function compactVehicle(vehicle: Vehicle): Vehicle {
  return Object.fromEntries(
    Object.entries(vehicle).filter(([, value]) => value !== undefined),
  ) as Vehicle;
}

function sanitizeVehicles(vehicles: Vehicle[]) {
  return vehicles.map(compactVehicle);
}

function currentMonthScore(user: ReturnType<typeof useStore.getState>['user']) {
  const currentKey = new Date().toISOString().slice(0, 7);
  const rows = user?.recentDriveHistory ?? [];
  const monthRows = rows.filter((item) => item.date?.slice(0, 7) === currentKey);
  if (monthRows.length > 0) {
    return monthRows.reduce((sum, item) => sum + (item.score ?? 0), 0);
  }
  return user?.totalScore ?? 0;
}

function driverRank(points: number, language: string) {
  const tiers = [
    { name: language === 'id' ? 'Rookie Driver' : 'Rookie Driver', min: 0, next: 150, color: '#64748B', icon: 'shield-outline' as const },
    { name: language === 'id' ? 'Bronze Driver' : 'Bronze Driver', min: 150, next: 400, color: '#B7791F', icon: 'shield-outline' as const },
    { name: language === 'id' ? 'Silver Driver' : 'Silver Driver', min: 400, next: 800, color: '#94A3B8', icon: 'shield-half-outline' as const },
    { name: language === 'id' ? 'Gold Driver' : 'Gold Driver', min: 800, next: 1250, color: '#F59E0B', icon: 'shield-checkmark' as const },
    { name: language === 'id' ? 'Platinum Driver' : 'Platinum Driver', min: 1250, next: 2000, color: '#38BDF8', icon: 'diamond-outline' as const },
    { name: language === 'id' ? 'Zen Master' : 'Zen Master', min: 2000, next: 2000, color: '#C99700', icon: 'sparkles' as const },
  ];
  const tier = [...tiers].reverse().find((item) => points >= item.min) ?? tiers[0];
  const progress = Math.max(0, Math.min(1, (points - tier.min) / Math.max(1, tier.next - tier.min)));
  return { ...tier, progress, remaining: Math.max(0, tier.next - points) };
}

function driverRankTiers(language: string) {
  return [
    { name: language === 'id' ? 'Rookie Driver' : 'Rookie Driver', min: 0, color: '#64748B', icon: 'shield-outline' as const },
    { name: language === 'id' ? 'Bronze Driver' : 'Bronze Driver', min: 150, color: '#B7791F', icon: 'shield-outline' as const },
    { name: language === 'id' ? 'Silver Driver' : 'Silver Driver', min: 400, color: '#94A3B8', icon: 'shield-half-outline' as const },
    { name: language === 'id' ? 'Gold Driver' : 'Gold Driver', min: 800, color: '#F59E0B', icon: 'shield-checkmark' as const },
    { name: language === 'id' ? 'Platinum Driver' : 'Platinum Driver', min: 1250, color: '#38BDF8', icon: 'diamond-outline' as const },
    { name: language === 'id' ? 'Zen Master' : 'Zen Master', min: 2000, color: '#C99700', icon: 'sparkles' as const },
  ];
}

export default function ProfileScreen() {
  const { t } = useTranslation();
  // ✅ Fix 1: useTheme only exports { isDark, toggleTheme, colors } — no mode/setMode
  const { colors, isDark, toggleTheme } = useTheme();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const language = useStore((s) => s.language);
  const setLanguage = useStore((s) => s.setLanguage);

  const [saving, setSaving] = useState(false);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehicleForm, setVehicleForm] = useState({
    brand: '',
    model: '',
    category: '' as VehicleCategory | '',
    year: '',
    plateNumber: '',
    lastServiceAt: '',
    lastOilChangeAt: '',
    lastTirePressureCheckAt: '',
    currentTirePsi: '',
    recommendedTirePsi: '',
  });
  const [pickerField, setPickerField] = useState<'brand' | 'category' | null>(null);
  const [calendarField, setCalendarField] = useState<VehicleDateField | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [showRankModal, setShowRankModal] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (calendarField) {
        setCalendarField(null);
        return true;
      }
      if (pickerField) {
        setPickerField(null);
        return true;
      }
      if (vehicleModalOpen) {
        setVehicleModalOpen(false);
        return true;
      }
      if (showRankModal) {
        setShowRankModal(false);
        return true;
      }
      if (selectedPhoto) {
        setSelectedPhoto(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [calendarField, pickerField, selectedPhoto, showRankModal, vehicleModalOpen]);

  const vehiclePsiMatch = findVehiclePsiMatch({
    brand: vehicleForm.brand,
    model: vehicleForm.model,
    year: vehicleForm.year,
  });
  const hasVehiclePsiLookupInput =
    !!vehicleForm.brand.trim() &&
    !!vehicleForm.model.trim() &&
    /^\d{4}$/.test(vehicleForm.year.trim());

  // ✅ Fix 2: vehicles is now an array — derive display string from primary vehicle
  const primaryVehicle = user?.vehicles?.find((v) => v.isPrimary) ?? user?.vehicles?.[0];
  const vehicleDisplay = primaryVehicle
    ? `${primaryVehicle.brand}${primaryVehicle.model ? ` ${primaryVehicle.model}` : ''} ${primaryVehicle.year}`
    : t('notSet');
  const sortedVehicles = [...(user?.vehicles ?? [])].sort((a, b) => Number(!!b.isPrimary) - Number(!!a.isPrimary));
  const publicBadges = getPublicAchievementBadges(user, language);
  const monthPoints = currentMonthScore(user);
  const rank = driverRank(monthPoints, language);
  const rankTiers = driverRankTiers(language);

  const toggleLanguage = () => {
    const next = language === 'en' ? 'id' : 'en';
    setLanguage(next);
    i18n.changeLanguage(next);
  };

  const persistVehicles = async (vehicles: Vehicle[]) => {
    if (!user) return;
    const cleanVehicles = sanitizeVehicles(vehicles);
    await updateProfile(user.uid, { vehicles: cleanVehicles });
    setUser({ ...user, vehicles: cleanVehicles });
  };

  const openVehicleModal = (vehicle?: Vehicle) => {
    setEditingVehicleId(vehicle?.id ?? null);
    setVehicleForm({
      brand: vehicle?.brand ?? '',
      model: vehicle?.model ?? '',
      category: vehicle?.category ?? '',
      year: vehicle?.year ? String(vehicle.year) : '',
      plateNumber: vehicle?.plateNumber ?? '',
      lastServiceAt: vehicle?.lastServiceAt ?? '',
      lastOilChangeAt: vehicle?.lastOilChangeAt ?? '',
      lastTirePressureCheckAt: vehicle?.lastTirePressureCheckAt ?? '',
      currentTirePsi: vehicle?.currentTirePsi ? String(vehicle.currentTirePsi) : '',
      recommendedTirePsi: vehicle?.recommendedTirePsi ? String(vehicle.recommendedTirePsi) : '',
    });
    setVehicleModalOpen(true);
  };

  const openCalendar = (field: VehicleDateField) => {
    const currentValue = vehicleForm[field];
    const parsed = currentValue ? new Date(`${currentValue}T00:00:00`) : new Date();
    setCalendarMonth(Number.isNaN(parsed.getTime()) ? new Date() : parsed);
    setCalendarField(field);
  };

  const pickCalendarDate = (day: number) => {
    if (!calendarField) return;
    const picked = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day);
    if (picked > new Date()) {
      Alert.alert('Error', `${t('dateFieldError')}: ${t('dateCannotBeFuture')}`);
      return;
    }
    setVehicleForm((prev) => ({ ...prev, [calendarField]: formatDateValue(picked) }));
    setCalendarField(null);
  };

  const handleSaveVehicle = async () => {
    if (!user) return;
    if (!vehicleForm.category) {
      Alert.alert('Error', `${t('vehicleCategory')}: ${t('selectCategory')}`);
      return;
    }
    if (!vehicleForm.brand.trim()) {
      Alert.alert('Error', `${t('brandOnly')}: ${t('selectBrand')}`);
      return;
    }
    const year = Number(vehicleForm.year);
    if (!Number.isInteger(year) || year < 1980 || year > new Date().getFullYear() + 1) {
      Alert.alert('Error', `${t('year')}: ${t('invalidYear')}`);
      return;
    }
    const normalizedDates: Partial<Record<VehicleDateField, string>> = {};
    for (const field of VEHICLE_DATE_FIELDS) {
      const normalized = normalizeDateInput(vehicleForm[field.key]);
      if (normalized === null) {
        Alert.alert('Error', `${t(field.labelKey)}: ${t('chooseDateFromCalendar')}`);
        return;
      }
      normalizedDates[field.key] = normalized;
    }
    const currentTirePsi = parsePsi(vehicleForm.currentTirePsi);
    if (currentTirePsi === null) {
      Alert.alert('Error', `${t('currentPsi')}: ${t('invalidPsi')}`);
      return;
    }
    const recommendedTirePsi = vehiclePsiMatch?.psi;
    const vehicles = [...(user.vehicles ?? [])];
    const nextVehicle: Vehicle = compactVehicle({
      id: editingVehicleId ?? `${Date.now()}`,
      brand: vehicleForm.brand.trim(),
      model: vehicleForm.model.trim() || undefined,
      category: vehicleForm.category || undefined,
      year,
      plateNumber: vehicleForm.plateNumber.trim() || undefined,
      lastServiceAt: normalizedDates.lastServiceAt,
      lastOilChangeAt: normalizedDates.lastOilChangeAt,
      lastTirePressureCheckAt: normalizedDates.lastTirePressureCheckAt,
      currentTirePsi,
      recommendedTirePsi,
      isPrimary: vehicles.length === 0,
    });
    const nextVehicles = editingVehicleId
      ? vehicles.map((vehicle) => vehicle.id === editingVehicleId ? { ...vehicle, ...nextVehicle, isPrimary: vehicle.isPrimary } : vehicle)
      : [...vehicles, nextVehicle];

    setSaving(true);
    try {
      await persistVehicles(nextVehicles);
      setVehicleModalOpen(false);
    } catch {
      Alert.alert('Error', 'Could not save vehicle. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrimaryVehicle = async (vehicleId: string) => {
    if (!user) return;
    const vehicles = (user.vehicles ?? []).map((vehicle) => ({
      ...vehicle,
      isPrimary: vehicle.id === vehicleId,
    }));
    await persistVehicles(vehicles);
  };

  const handleRemoveVehicle = async (vehicleId: string) => {
    if (!user) return;
    const vehicles = (user.vehicles ?? []).filter((vehicle) => vehicle.id !== vehicleId);
    if (vehicles.length > 0 && !vehicles.some((vehicle) => vehicle.isPrimary)) {
      vehicles[0].isPrimary = true;
    }
    await persistVehicles(vehicles);
  };

  const handleDndToggle = async (enabled: boolean) => {
    if (!user) return;
    await updateProfile(user.uid, { dndEnabled: enabled });
    setUser({ ...user, dndEnabled: enabled });
  };

  const handleHideFriendProfileToggle = async (enabled: boolean) => {
    if (!user) return;
    await updateProfile(user.uid, { hideFriendProfile: enabled });
    setUser({ ...user, hideFriendProfile: enabled });
  };

  const handleLookupPsi = () => {
    const query = encodeURIComponent(`${vehicleForm.brand || 'car'} ${vehicleForm.model || ''} ${vehicleForm.year || ''} recommended tire pressure psi owner manual door placard`);
    Linking.openURL(`https://www.google.com/search?q=${query}`);
  };

  const pickerOptions = pickerField === 'brand' ? VEHICLE_BRANDS : VEHICLE_CATEGORIES;
  const calendarYear = calendarMonth.getFullYear();
  const calendarMonthIndex = calendarMonth.getMonth();
  const firstWeekday = new Date(calendarYear, calendarMonthIndex, 1).getDay();
  const daysInMonth = new Date(calendarYear, calendarMonthIndex + 1, 0).getDate();
  const calendarDays = [
    ...Array.from({ length: firstWeekday }, () => 0),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  const calendarTitle = calendarMonth.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', {
    month: 'long',
    year: 'numeric',
  });

  const scoreColor =
    (user?.totalScore ?? 0) >= 500 ? colors.primary :
    (user?.totalScore ?? 0) >= 200 ? colors.warning : colors.textSecondary;
  const avatarPhotoURL = user?.photoURL;
  const inviteLink = user?.driverID ? `https://zendriving.app/add-friend?driverID=${encodeURIComponent(user.driverID)}` : '';

  const handleShareDriverCard = async () => {
    if (!user?.driverID) return;
    try {
      await Share.share({ message: inviteLink });
    } catch {
      Alert.alert('Error', 'Could not open share sheet.');
    }
  };

  const handleCopyDriverLink = async () => {
    if (!user?.driverID) return;
    const text = user.driverID;
    try {
      if (ZenDnd?.copyText) {
        await ZenDnd.copyText(text);
        Alert.alert(t('copied'), text);
      } else {
        await Share.share({ message: text });
      }
    } catch {
      Alert.alert('Error', 'Could not copy link.');
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{t('profile')}</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.iconBtn3d, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
              onPress={toggleTheme}
              accessibilityLabel={isDark ? t('lightMode') : t('darkMode')}
            >
              <Ionicons name={isDark ? 'sunny' : 'moon'} size={21} color={isDark ? '#FBBF24' : colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn3d, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
              onPress={() => router.push('/settings')}
            >
              <Ionicons name="settings-sharp" size={21} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Avatar */}
        <View style={styles.avatarSection}>
          <TouchableOpacity
            style={[styles.avatar, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
            activeOpacity={avatarPhotoURL ? 0.82 : 1}
            onPress={() => avatarPhotoURL && setSelectedPhoto(avatarPhotoURL)}
          >
            {avatarPhotoURL ? (
              <Image source={{ uri: avatarPhotoURL }} style={styles.avatarImage} />
            ) : (
              <Text style={[styles.avatarText, { color: colors.textPrimary }]}>
                {(user?.name ?? 'D')[0].toUpperCase()}
              </Text>
            )}
          </TouchableOpacity>
          <Text style={[styles.nameText, { color: colors.textPrimary }]}>{user?.name ?? '—'}</Text>
          <Text style={[styles.emailText, { color: colors.textMuted }]}>{user?.email ?? ''}</Text>
        </View>

        {/* Driver ID card */}
        <View style={[styles.idCard, { backgroundColor: colors.surface, borderColor: colors.primary + '40' }, Shadow.card]}>
          <View style={styles.idCardTop}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.idCardBrand, { color: colors.primary }]}>ZEN Driving</Text>
              <Text style={[styles.idLabel, { color: colors.textMuted }]}>{t('driverID')}</Text>
            </View>
            <View style={styles.idActions}>
              <TouchableOpacity
                style={[styles.idActionBtn, { backgroundColor: colors.primary }]}
                onPress={handleShareDriverCard}
                accessibilityLabel={t('share')}
              >
                <Ionicons name="share-social" size={17} color={colors.textOnPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.idActionBtnGhost, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
                onPress={handleCopyDriverLink}
                accessibilityLabel={t('copy')}
              >
                <Ionicons name="copy" size={17} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>
          <Text style={[styles.idValue, { color: colors.textPrimary }]} selectable>{user?.driverID ?? '—'}</Text>
          {publicBadges.length > 0 && (
            <View style={styles.publicBadgeRail}>
              {publicBadges.map((badge) => (
                <View
                  key={badge.id}
                  style={[styles.publicBadgeChip, { backgroundColor: `${badge.tone}18`, borderColor: `${badge.tone}70` }]}
                >
                  <View style={[styles.publicBadgeIcon, { backgroundColor: badge.tone }]}>
                    <Ionicons name={badge.icon as any} size={13} color="#FFFFFF" style={{ transform: [{ rotate: '-45deg' }] }} />
                  </View>
                  <Text style={[styles.publicBadgeText, { color: badge.tone }]} numberOfLines={1}>{badge.title}</Text>
                </View>
              ))}
            </View>
          )}
          <Text style={[styles.idHint, { color: colors.textMuted }]}>{t('shareDriverId')}</Text>
        </View>

        <TouchableOpacity
          style={[styles.rankProfileCard, { backgroundColor: colors.surface, borderColor: rank.color + '70' }, Shadow.card]}
          onPress={() => setShowRankModal(true)}
          activeOpacity={0.86}
        >
          <View style={[styles.rankProfileIcon, { backgroundColor: rank.color + '20' }]}>
            <Ionicons name={rank.icon as any} size={24} color={rank.color} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.rankProfileName, { color: colors.textPrimary }]}>{rank.name}</Text>
            <Text style={[styles.rankProfileSub, { color: colors.textMuted }]}>
              {language === 'id'
                ? `${Math.round(monthPoints)} poin bulan ini`
                : `${Math.round(monthPoints)} points this month`}
            </Text>
            <View style={[styles.rankProfileTrack, { backgroundColor: colors.border }]}>
              <View style={[styles.rankProfileFill, { width: `${rank.progress * 100}%`, backgroundColor: rank.color }]} />
            </View>
          </View>
          <Text style={[styles.rankProfileNext, { color: rank.color }]}>
            {rank.remaining === 0 ? 'MAX' : `+${Math.round(rank.remaining)}`}
          </Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
        </TouchableOpacity>

        {/* Stats moved to Progress */}
        {false && <View style={styles.statsRow}>
          {[
            { value: user?.totalScore ?? 0, label: t('totalPoints'), color: scoreColor },
            { value: user?.totalTrips ?? 0, label: t('totalTrips'),  color: colors.textPrimary },
            {
              value: user?.totalTrips
                ? Math.round((user?.totalScore ?? 0) / (user?.totalTrips ?? 1))
                : 0,
              label: t('avgScore'),
              color: colors.textPrimary,
            },
          ].map((stat) => (
            <View
              key={stat.label}
              style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Text style={[styles.statValue, { color: stat.color }]}>{stat.value}</Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{stat.label}</Text>
            </View>
          ))}
        </View>}

        {/* Vehicle */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{t('vehicleGarage')}</Text>

          {/* Vehicle — taps through to vehicle management */}
          <TouchableOpacity
            style={[styles.addVehicleCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => openVehicleModal()}
          >
            <Ionicons name="add-circle" size={21} color={colors.primary} />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('addVehicle')}</Text>
            {/* ✅ Fix 2: vehicleDisplay derived from vehicles array above */}
            <View style={{ flex: 1 }} />
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vehicleList}>
            {sortedVehicles.map((vehicle) => (
              <View
                key={vehicle.id}
                style={[
                  styles.vehicleCard,
                  {
                    backgroundColor: vehicle.isPrimary ? colors.primary + '10' : colors.surface,
                    borderColor: vehicle.isPrimary ? colors.primary : colors.border,
                  },
                  vehicle.isPrimary && styles.vehicleCardPrimary,
                ]}
              >
                <View style={styles.vehicleCardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.vehicleName, { color: colors.textPrimary }]}>
                      {`${vehicle.brand}${vehicle.model ? ` ${vehicle.model}` : ''} ${vehicle.year}`}
                    </Text>
                    <Text style={[styles.vehicleMeta, { color: colors.textMuted }]}>
                      {[vehicle.category, vehicle.plateNumber || t('plateNumber')].filter(Boolean).join(' - ')}
                    </Text>
                  </View>
                  {vehicle.isPrimary && (
                    <View style={[styles.primaryBadge, { backgroundColor: colors.primary }]}>
                      <Ionicons name="star" size={10} color={colors.textOnPrimary} />
                      <Text style={[styles.primaryBadgeText, { color: colors.textOnPrimary }]}>{t('primaryVehicle')}</Text>
                    </View>
                  )}
                </View>
                <View style={styles.maintenanceGrid}>
                  {[
                    [t('lastService'), vehicle.lastServiceAt],
                    [t('lastOilChange'), vehicle.lastOilChangeAt],
                    [t('lastTirePressureCheck'), vehicle.lastTirePressureCheckAt],
                    [t('currentPsi'), vehicle.currentTirePsi ? `${vehicle.currentTirePsi} PSI` : undefined],
                    [t('recommendedPsi'), vehicle.recommendedTirePsi ? `${vehicle.recommendedTirePsi} PSI` : undefined],
                  ].map(([label, value]) => (
                    <View key={label} style={styles.maintenanceItem}>
                      <Text style={[styles.maintenanceLabel, { color: colors.textMuted }]}>{label}</Text>
                      <Text style={[styles.maintenanceValue, { color: colors.textPrimary }]}>{value || t('notSet')}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.vehicleActions}>
                  {!vehicle.isPrimary && (
                    <TouchableOpacity onPress={() => handlePrimaryVehicle(vehicle.id)} style={styles.vehicleActionBtn}>
                      <Text style={[styles.vehicleActionText, { color: colors.primary }]}>{t('changeVehicle')}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={() => openVehicleModal(vehicle)} style={styles.vehicleActionBtn}>
                    <Text style={[styles.vehicleActionText, { color: colors.textSecondary }]}>{t('edit')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => handleRemoveVehicle(vehicle.id)} style={styles.vehicleActionBtn}>
                    <Text style={[styles.vehicleActionText, { color: colors.danger }]}>{t('delete')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </ScrollView>

          {false && (
          <>
          {/* Language */}
          <TouchableOpacity
            style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={toggleLanguage}
          >
            <Ionicons name="language" size={20} color={colors.textSecondary} />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('language')}</Text>
            <Text style={[styles.settingValue, { color: colors.textSecondary }]}>
              {language === 'en' ? 'English' : 'Indonesia'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="notifications-off" size={20} color={colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('dndWhileDriving')}</Text>
              <Text style={[styles.settingHint, { color: colors.textMuted }]}>{t('dndWhileDrivingHint')}</Text>
            </View>
            <Switch
              value={!!user?.dndEnabled}
              onValueChange={handleDndToggle}
              trackColor={{ false: '#D1D5DB', true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="lock-closed" size={20} color={colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('hideFriendProfile')}</Text>
              <Text style={[styles.settingHint, { color: colors.textMuted }]}>{t('hideFriendProfileHint')}</Text>
            </View>
            <Switch
              value={!!user?.hideFriendProfile}
              onValueChange={handleHideFriendProfileToggle}
              trackColor={{ false: '#D1D5DB', true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* Emergency Contacts */}
          <TouchableOpacity
            style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => router.push('/emergency')}
          >
            <Ionicons name="call" size={20} color={colors.danger} />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('emergencyContacts')}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          {/* Driver Check */}
          <TouchableOpacity
            style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => router.push('/safety/driver')}
          >
            <Ionicons name="person-circle-outline" size={20} color={colors.textSecondary} />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('driverConditionCheck')}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          {/* ── Appearance ── */}
          <Text style={[styles.sectionTitle, { color: colors.textMuted, marginTop: Spacing.lg }]}>
            {t('appearance')}
          </Text>

          {/* ✅ Fix 1: Simple Switch using isDark + toggleTheme — no mode/setMode needed */}
          <View style={[styles.settingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons
              name={isDark ? 'moon' : 'sunny'}
              size={20}
              color={isDark ? '#818CF8' : '#F59E0B'}
            />
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
              {isDark ? t('darkMode') : t('lightMode')}
            </Text>
            <Switch
              value={isDark}
              onValueChange={toggleTheme}
              trackColor={{ false: '#D1D5DB', true: '#4F46E5' }}
              thumbColor="#FFFFFF"
            />
          </View>
          </>
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      <Modal visible={!!selectedPhoto} transparent animationType="fade">
        <TouchableOpacity style={styles.photoOverlay} activeOpacity={1} onPress={() => setSelectedPhoto(null)}>
          {selectedPhoto && <Image source={{ uri: selectedPhoto }} style={styles.fullPhoto} resizeMode="contain" />}
        </TouchableOpacity>
      </Modal>

      <Modal visible={showRankModal} transparent animationType="fade">
        <TouchableOpacity style={styles.rankOverlay} activeOpacity={1} onPress={() => setShowRankModal(false)}>
          <TouchableOpacity
            activeOpacity={1}
            style={[styles.rankModal, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
          >
            <View style={styles.rankModalTop}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.rankModalTitle, { color: colors.textPrimary }]}>{language === 'id' ? 'Daftar rank' : 'Rank list'}</Text>
                <Text style={[styles.rankModalSub, { color: colors.textMuted }]}>
                  {language === 'id' ? 'Berdasarkan poin bulan berjalan.' : 'Based on current monthly points.'}
                </Text>
              </View>
              <TouchableOpacity style={[styles.rankModalClose, { backgroundColor: colors.surface }]} onPress={() => setShowRankModal(false)}>
                <Ionicons name="close" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={styles.rankTierList}>
              {rankTiers.map((tier) => {
                const active = tier.name === rank.name;
                return (
                  <View
                    key={tier.name}
                    style={[
                      styles.rankTierRow,
                      {
                        backgroundColor: active ? `${tier.color}18` : colors.surface,
                        borderColor: active ? tier.color : colors.border,
                      },
                    ]}
                  >
                    <View style={[styles.rankTierIcon, { backgroundColor: `${tier.color}22` }]}>
                      <Ionicons name={tier.icon as any} size={18} color={tier.color} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.rankTierName, { color: colors.textPrimary }]}>{tier.name}</Text>
                      <Text style={[styles.rankTierPts, { color: colors.textMuted }]}>
                        {tier.min === 0
                          ? (language === 'id' ? 'Mulai dari 0 poin' : 'Starts at 0 pts')
                          : (language === 'id' ? `${tier.min}+ poin` : `${tier.min}+ pts`)}
                      </Text>
                    </View>
                    {active && <Ionicons name="checkmark-circle" size={19} color={tier.color} />}
                  </View>
                );
              })}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal visible={vehicleModalOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.vehicleModal, { backgroundColor: colors.surfaceElevated }]}>
            <View style={styles.vehicleModalHeader}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {editingVehicleId ? t('edit') : t('addVehicle')}
              </Text>
              <TouchableOpacity onPress={() => setVehicleModalOpen(false)}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView
              style={styles.vehicleFormScroll}
              contentContainerStyle={styles.vehicleFormContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{t('vehicleCategory')}</Text>
                <TouchableOpacity
                  style={[styles.vehicleInput, styles.dropdownInput, { borderColor: colors.border }]}
                  onPress={() => setPickerField('category')}
                >
                  <Text style={{ color: vehicleForm.category ? colors.textPrimary : colors.textMuted }}>
                    {vehicleForm.category || t('selectCategory')}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{t('brandOnly')}</Text>
                <TouchableOpacity
                  style={[styles.vehicleInput, styles.dropdownInput, { borderColor: colors.border }]}
                  onPress={() => setPickerField('brand')}
                >
                  <Text style={{ color: vehicleForm.brand ? colors.textPrimary : colors.textMuted }}>
                    {vehicleForm.brand || t('selectBrand')}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              {[
                ['model', t('model')],
                ['year', t('year')],
                ['plateNumber', t('plateNumber')],
                ['currentTirePsi', t('currentPsi')],
              ].map(([key, label]) => (
                <View key={key} style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{label}</Text>
                  <TextInput
                    style={[styles.vehicleInput, { color: colors.textPrimary, borderColor: colors.border }]}
                    value={(vehicleForm as any)[key]}
                    onChangeText={(value) => setVehicleForm((prev) => ({ ...prev, [key]: value }))}
                    placeholder={label}
                    placeholderTextColor={colors.textMuted}
                    keyboardType={key === 'year' || key.includes('Psi') ? 'numeric' : 'default'}
                  />
                </View>
              ))}
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{t('recommendedPsi')}</Text>
                <View style={[styles.vehicleInput, styles.dropdownInput, styles.readOnlyInput, { borderColor: colors.border }]}>
                  <Text style={{ color: vehiclePsiMatch ? colors.textPrimary : hasVehiclePsiLookupInput ? colors.danger : colors.textMuted, fontWeight: '800' }}>
                    {vehiclePsiMatch
                      ? `${vehiclePsiMatch.psi} PSI`
                      : hasVehiclePsiLookupInput
                        ? t('vehicleNotFoundInDatabase')
                        : t('notSet')}
                  </Text>
                  <Ionicons
                    name={vehiclePsiMatch ? 'sparkles' : hasVehiclePsiLookupInput ? 'alert-circle-outline' : 'search-outline'}
                    size={18}
                    color={vehiclePsiMatch ? colors.primary : colors.textMuted}
                  />
                </View>
              </View>
              {vehiclePsiMatch && (
                <View style={[styles.psiHelper, { borderColor: colors.border }]}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                  <Text style={[styles.psiHelperText, { color: colors.textMuted }]}>
                    {t('psiDatabaseMatch')}: {vehiclePsiMatch.label}
                  </Text>
                </View>
              )}
              {VEHICLE_DATE_FIELDS.map((field) => (
                <View key={field.key} style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{t(field.labelKey)}</Text>
                  <TouchableOpacity
                    style={[styles.vehicleInput, styles.dropdownInput, { borderColor: colors.border }]}
                    onPress={() => openCalendar(field.key)}
                  >
                    <Text style={{ color: vehicleForm[field.key] ? colors.textPrimary : colors.textMuted }}>
                      {vehicleForm[field.key] || t('tapToChooseDate')}
                    </Text>
                    <Ionicons name="calendar-outline" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              ))}
              <View style={[styles.psiHelper, { borderColor: colors.border }]}>
                <Ionicons name="information-circle" size={16} color={colors.textMuted} />
                <Text style={[styles.psiHelperText, { color: colors.textMuted }]}>{t('psiHint')}</Text>
              </View>
              {hasVehiclePsiLookupInput && !vehiclePsiMatch && (
                <View style={[styles.psiLookupCard, { borderColor: colors.dangerLight, backgroundColor: colors.dangerLight }]}>
                  <View style={styles.psiLookupTop}>
                    <Ionicons name="alert-circle" size={18} color={colors.danger} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.psiLookupTitle, { color: colors.danger }]}>{t('vehicleNotFoundInDatabase')}</Text>
                      <Text style={[styles.psiLookupHint, { color: colors.textSecondary }]}>{t('psiHint')}</Text>
                    </View>
                  </View>
                  <TouchableOpacity style={[styles.lookupPsiBtn, { borderColor: colors.danger, backgroundColor: colors.surfaceElevated }]} onPress={handleLookupPsi}>
                    <Ionicons name="search" size={16} color={colors.danger} />
                    <Text style={[styles.lookupPsiText, { color: colors.danger }]}>{t('lookupPsi')}</Text>
                  </TouchableOpacity>
                </View>
              )}
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: colors.primary }]}
                onPress={handleSaveVehicle}
                disabled={saving}
              >
                {saving
                  ? <ActivityIndicator size="small" color={colors.textOnPrimary} />
                  : <Text style={[styles.modalSaveText, { color: colors.textOnPrimary }]}>{t('saveVehicle')}</Text>
                }
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={!!pickerField} transparent animationType="fade">
        <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setPickerField(null)}>
          <View style={[styles.pickerCard, { backgroundColor: colors.surfaceElevated }]}>
            <Text style={[styles.pickerTitle, { color: colors.textPrimary }]}>
              {pickerField === 'brand' ? t('selectBrand') : t('selectCategory')}
            </Text>
            <ScrollView style={styles.pickerList}>
              {pickerOptions.map((option) => (
                <TouchableOpacity
                  key={option}
                  style={[styles.pickerOption, { borderBottomColor: colors.border }]}
                  onPress={() => {
                    if (pickerField === 'brand') {
                      setVehicleForm((prev) => ({ ...prev, brand: option }));
                    } else {
                      setVehicleForm((prev) => ({ ...prev, category: option as VehicleCategory }));
                    }
                    setPickerField(null);
                  }}
                >
                  <Text style={[styles.pickerOptionText, { color: colors.textPrimary }]}>{option}</Text>
                  {(pickerField === 'brand' ? vehicleForm.brand : vehicleForm.category) === option && (
                    <Ionicons name="checkmark" size={18} color={colors.primary} />
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
      <Modal visible={!!calendarField} transparent animationType="fade">
        <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setCalendarField(null)}>
          <TouchableOpacity activeOpacity={1} style={[styles.calendarCard, { backgroundColor: colors.surfaceElevated }]}>
            <View style={styles.calendarHeader}>
              <TouchableOpacity
                style={styles.calendarNavBtn}
                onPress={() => setCalendarMonth(new Date(calendarYear - 1, calendarMonthIndex, 1))}
              >
                <Ionicons name="play-back" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.calendarNavBtn}
                onPress={() => setCalendarMonth(new Date(calendarYear, calendarMonthIndex - 1, 1))}
              >
                <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[styles.calendarTitle, { color: colors.textPrimary }]}>{calendarTitle}</Text>
              <TouchableOpacity
                style={styles.calendarNavBtn}
                onPress={() => setCalendarMonth(new Date(calendarYear, calendarMonthIndex + 1, 1))}
              >
                <Ionicons name="chevron-forward" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.calendarNavBtn}
                onPress={() => setCalendarMonth(new Date(calendarYear + 1, calendarMonthIndex, 1))}
              >
                <Ionicons name="play-forward" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={styles.weekdayRow}>
              {WEEKDAYS.map((day, index) => (
                <Text key={`${day}-${index}`} style={[styles.weekdayText, { color: colors.textMuted }]}>{day}</Text>
              ))}
            </View>
            <View style={styles.calendarGrid}>
              {calendarDays.map((day, index) => {
                const dateValue = day ? formatDateValue(new Date(calendarYear, calendarMonthIndex, day)) : '';
                const isSelected = !!calendarField && vehicleForm[calendarField] === dateValue;
                const isFuture = day ? new Date(calendarYear, calendarMonthIndex, day) > new Date() : false;
                return (
                  <TouchableOpacity
                    key={`${day}-${index}`}
                    style={[
                      styles.calendarDay,
                      isSelected && { backgroundColor: colors.primary },
                      isFuture && styles.calendarDayDisabled,
                    ]}
                    disabled={!day || isFuture}
                    onPress={() => pickCalendarDate(day)}
                  >
                    {!!day && (
                      <Text style={[
                        styles.calendarDayText,
                        { color: isSelected ? colors.textOnPrimary : colors.textPrimary },
                        isFuture && { color: colors.textMuted },
                      ]}>
                        {day}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn3d: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#111827',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.sm, paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs, borderWidth: 1,
  },
  editBtnText: { fontWeight: '700', fontSize: Typography.sm },

  avatarSection: { alignItems: 'center', paddingVertical: Spacing.xl, gap: Spacing.sm },
  avatar: { width: 88, height: 88, borderRadius: 44, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: 88, height: 88, borderRadius: 44 },
  avatarText: { fontSize: Typography.display, fontWeight: '900' },
  profileEditBlock: { width: '100%', paddingHorizontal: Spacing.xl, alignItems: 'center', gap: Spacing.sm },
  nameText: { fontSize: Typography.xl, fontWeight: '800' },
  nameInput: {
    fontSize: Typography.xl, fontWeight: '800',
    borderBottomWidth: 2, paddingBottom: 4, minWidth: 160, textAlign: 'center',
  },
  galleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  galleryBtnText: {
    fontSize: Typography.sm,
    fontWeight: '800',
  },
  removePhotoBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  removePhotoText: { fontSize: Typography.sm, fontWeight: '700' },
  emailText: { fontSize: Typography.sm },
  profileEditPill: {
    minHeight: 34,
    borderRadius: 17,
    borderWidth: 1,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  profileEditPillText: { fontSize: Typography.xs, fontWeight: '900' },

  idCard: {
    marginHorizontal: Spacing.xl, marginBottom: Spacing.lg,
    borderRadius: Radius.xl, padding: Spacing.lg, borderWidth: 1,
  },
  idCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md, gap: Spacing.md },
  idCardBrand: { fontSize: Typography.sm, fontWeight: '700', letterSpacing: 1 },
  idLabel: { fontSize: Typography.xs, textTransform: 'uppercase', letterSpacing: 1.5 },
  idValue: { fontSize: Typography.xl, fontWeight: '900', letterSpacing: 1.5, marginTop: 2 },
  publicBadgeRail: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: Spacing.md },
  publicBadgeChip: {
    maxWidth: '48%',
    minHeight: 36,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  publicBadgeIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
  },
  publicBadgeText: { flexShrink: 1, fontSize: 10, fontWeight: '900' },
  rankProfileCard: {
    marginHorizontal: Spacing.xl,
    marginTop: -Spacing.sm,
    marginBottom: Spacing.lg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  rankProfileIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankProfileName: { fontSize: Typography.md, fontWeight: '900' },
  rankProfileSub: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  rankProfileTrack: { height: 6, borderRadius: 99, overflow: 'hidden', marginTop: 9 },
  rankProfileFill: { height: '100%', borderRadius: 99 },
  rankProfileNext: { fontSize: Typography.sm, fontWeight: '900' },
  rankOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.56)',
    justifyContent: 'flex-end',
  },
  rankModal: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  rankModalTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  rankModalTitle: { fontSize: Typography.lg, fontWeight: '900' },
  rankModalSub: { fontSize: Typography.xs, fontWeight: '800', marginTop: 3 },
  rankModalClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankTierList: { gap: Spacing.sm },
  rankTierRow: {
    minHeight: 58,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  rankTierIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankTierName: { fontSize: Typography.sm, fontWeight: '900' },
  rankTierPts: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  idHint: { fontSize: Typography.xs, marginTop: Spacing.sm },
  idActions: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  idActionBtn: {
    width: 42,
    height: 38,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  idActionBtnGhost: {
    width: 42,
    height: 38,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  idActionText: { fontSize: Typography.xs, fontWeight: '900' },
  photoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  fullPhoto: { width: '100%', height: '72%', borderRadius: Radius.md },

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
  addVehicleCard: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderRadius: Radius.md, padding: Spacing.lg,
    marginBottom: Spacing.sm, borderWidth: 1,
  },
  settingLabel: { flex: 1, fontSize: Typography.md },
  settingValue: { fontSize: Typography.sm },
  settingHint: { fontSize: Typography.xs, marginTop: 4, lineHeight: 16 },

  vehicleList: { gap: Spacing.sm, marginBottom: Spacing.md, paddingRight: Spacing.xl },
  vehicleCard: { width: 288, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  vehicleCardPrimary: { borderWidth: 2 },
  vehicleCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  vehicleName: { fontSize: Typography.md, fontWeight: '800' },
  vehicleMeta: { fontSize: Typography.xs, marginTop: 2 },
  primaryBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 4 },
  primaryBadgeText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  maintenanceGrid: { gap: 6 },
  maintenanceItem: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  maintenanceLabel: { flex: 1, fontSize: Typography.xs },
  maintenanceValue: { fontSize: Typography.xs, fontWeight: '700' },
  vehicleActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: 2 },
  vehicleActionBtn: { paddingVertical: 4, paddingRight: Spacing.sm },
  vehicleActionText: { fontSize: Typography.xs, fontWeight: '800' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' },
  vehicleModal: {
    borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    padding: Spacing.xl, maxHeight: '90%',
  },
  vehicleModalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: Typography.xl, fontWeight: '800', marginBottom: Spacing.sm },
  vehicleFormScroll: { maxHeight: '88%' },
  vehicleFormContent: { gap: Spacing.sm, paddingBottom: Spacing.md },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: Typography.xs, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  vehicleInput: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, fontSize: Typography.md },
  dropdownInput: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  readOnlyInput: { backgroundColor: 'rgba(46,124,246,0.08)' },
  psiHelper: {
    flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start',
    borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md,
  },
  psiHelperText: { flex: 1, fontSize: Typography.xs, lineHeight: 16 },
  psiLookupCard: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  psiLookupTop: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  psiLookupTitle: { fontSize: Typography.sm, fontWeight: '900' },
  psiLookupHint: { fontSize: Typography.xs, fontWeight: '700', lineHeight: 16, marginTop: 3 },
  lookupPsiBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md,
  },
  lookupPsiText: { fontSize: Typography.sm, fontWeight: '800' },
  modalSaveBtn: { borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.sm },
  modalSaveText: { fontSize: Typography.md, fontWeight: '800' },
  pickerOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center', padding: Spacing.xl,
  },
  pickerCard: { borderRadius: Radius.xl, maxHeight: '70%', paddingVertical: Spacing.md },
  pickerTitle: { fontSize: Typography.lg, fontWeight: '800', paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  pickerList: { maxHeight: 420 },
  pickerOption: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pickerOptionText: { fontSize: Typography.md, fontWeight: '600' },
  calendarCard: { borderRadius: Radius.xl, padding: Spacing.lg },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md },
  calendarNavBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  calendarTitle: { flex: 1, fontSize: Typography.lg, fontWeight: '800', textAlign: 'center' },
  weekdayRow: { flexDirection: 'row', marginBottom: Spacing.xs },
  weekdayText: { width: `${100 / 7}%`, textAlign: 'center', fontSize: Typography.xs, fontWeight: '800' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarDay: {
    width: `${100 / 7}%`, aspectRatio: 1,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  calendarDayDisabled: { opacity: 0.35 },
  calendarDayText: { fontSize: Typography.sm, fontWeight: '700' },

});
