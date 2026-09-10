import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  StatusBar,
  Animated,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { useStore, Vehicle } from '../../hooks/useStore';
import { saveVehicleCheck } from '../../services/firebase';
import { getVehicleMaintenanceItems, maintenanceLabelKey } from '../../services/vehicleMaintenance';

const VEHICLE_CHECKS = [
  { id: 'brakes', label: { en: 'Brakes work properly', id: 'Rem kendaraan berfungsi dengan baik' }, icon: 'disc' },
  { id: 'tires', label: { en: 'Tires are in good condition and pressure is enough', id: 'Ban dalam kondisi baik dan tekanan cukup' }, icon: 'ellipse-outline' },
  { id: 'lights', label: { en: 'Headlights and brake lights work properly', id: 'Lampu utama dan lampu rem berfungsi dengan baik' }, icon: 'flashlight' },
  { id: 'dashboard', label: { en: 'No warning indicator on the dashboard', id: 'Tidak ada indikator peringatan di dashboard' }, icon: 'speedometer-outline' },
  { id: 'stability', label: { en: 'Vehicle feels stable while driving', id: 'Kendaraan terasa stabil saat dikendarai' }, icon: 'car-sport' },
  { id: 'seatbelt', label: { en: 'Seat belt works properly', id: 'Sabuk pengaman berfungsi dengan baik' }, icon: 'shield-checkmark' },
  { id: 'mirror', label: { en: 'Mirrors are usable and adjusted', id: 'Spion berfungsi dan sudah disesuaikan' }, icon: 'eye' },
  { id: 'serious_issue', label: { en: 'The vehicle had a serious issue in the last month', id: 'Dalam 1 bulan terakhir, kendaraan mengalami masalah serius' }, icon: 'warning', isRisk: true },
];

type CheckResult = Record<string, boolean | null>;

function vehicleDisplayName(vehicle: Vehicle) {
  return `${vehicle.brand}${vehicle.model ? ` ${vehicle.model}` : ''} ${vehicle.year}`;
}

function parseVehicleDate(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function formatDate(value: string | undefined, language: 'en' | 'id', fallback: string) {
  const date = parseVehicleDate(value);
  if (!date) return fallback;
  return date.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', { day: '2-digit', month: 'short', year: 'numeric' });
}

function nextDue(value: string | undefined, intervalDays: number, language: 'en' | 'id', fallback: string) {
  const date = parseVehicleDate(value);
  if (!date) return fallback;
  const dueAt = addDays(date, intervalDays);
  const days = Math.ceil((dueAt.getTime() - Date.now()) / 86400000);
  if (days < 0) return language === 'id' ? `Lewat ${Math.abs(days)} hari` : `${Math.abs(days)}d overdue`;
  if (days === 0) return language === 'id' ? 'Hari ini' : 'Today';
  if (days <= 14) return language === 'id' ? `${days} hari lagi` : `${days}d left`;
  return dueAt.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function VehicleCheckScreen() {
  const { t, i18n } = useTranslation();
  const { isDark } = useTheme();
  const { user, updateUser } = useStore();
  const [answers, setAnswers] = useState<CheckResult>({});
  const [submitted, setSubmitted] = useState(false);
  const [isEarly, setIsEarly] = useState(false);
  const [bonusPoints, setBonusPoints] = useState(0);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const successAnim = useState(new Animated.Value(0))[0];

  const bg = isDark ? '#121212' : '#F5F7FA';
  const cardBg = isDark ? '#1E1E1E' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#1A1A2E';
  const subText = isDark ? '#9E9E9E' : '#666';
  const borderColor = isDark ? '#333' : '#E8E8E8';
  const accent = '#2E7CF6';
  const successGreen = '#22C55E';
  const language: 'en' | 'id' = i18n.language === 'id' ? 'id' : 'en';
  const copy = language === 'id'
    ? {
        earlyBonus: 'Cek lebih awal! Dapatkan bonus +20 poin',
        sectionNote: 'Jawab jujur untuk keselamatan berkendara Anda dan pengguna jalan lain.',
        checkedVehicle: 'Kendaraan yang dicek',
        maintenanceHistory: 'Riwayat perawatan',
        service: 'Servis',
        oil: 'Ganti oli',
        tireCheck: 'Cek tekanan ban',
        next: 'Berikutnya',
        tirePressure: 'Tekanan ban',
        vehicleDashboard: 'Dashboard kendaraan',
        kmRemaining: 'Sisa km',
        overdue: 'terlewat',
        notSet: 'Belum diisi',
        recommendationMissing: 'Kendaraan tidak ditemukan di database kami',
        recommended: 'rekomendasi',
        incompleteTitle: 'Belum Selesai',
        incompleteMessage: 'Mohon jawab semua pertanyaan sebelum melanjutkan.',
        saveError: 'Gagal menyimpan data. Coba lagi.',
        resultTitle: 'Pemeriksaan Selesai!',
        checkPoints: 'Poin Cek',
        timelyBonus: 'Bonus Tepat Waktu',
        totalPoints: 'Total Poin',
        bonusReason: 'Bonus poin karena cek lebih awal!',
        needsAttention: 'Perlu Perhatian',
        problemAdvice: 'Segera periksa ke bengkel terpercaya untuk keselamatan berkendara.',
        submit: 'Selesai Pemeriksaan',
      }
    : {
        earlyBonus: 'Early check! Get +20 bonus points',
        sectionNote: 'Answer honestly for your safety and other road users.',
        checkedVehicle: 'Vehicle being checked',
        maintenanceHistory: 'Maintenance history',
        service: 'Service',
        oil: 'Oil change',
        tireCheck: 'Tire pressure check',
        next: 'Next',
        tirePressure: 'Tire pressure',
        vehicleDashboard: 'Vehicle dashboard',
        kmRemaining: 'km left',
        overdue: 'overdue',
        notSet: 'Not set',
        recommendationMissing: 'Vehicle not found in our database',
        recommended: 'recommended',
        incompleteTitle: 'Not finished',
        incompleteMessage: 'Please answer every question before continuing.',
        saveError: 'Could not save data. Try again.',
        resultTitle: 'Check complete!',
        checkPoints: 'Check points',
        timelyBonus: 'On-time bonus',
        totalPoints: 'Total points',
        bonusReason: 'Bonus points for checking early!',
        needsAttention: 'Needs attention',
        problemAdvice: 'Please inspect this at a trusted workshop before driving.',
        submit: 'Finish check',
      };
  const checkItems = VEHICLE_CHECKS.map((check) => ({
    ...check,
    label: check.label[language],
  }));
  const vehicles = user?.vehicles ?? [];
  const selectedVehicle =
    vehicles.find((vehicle) => vehicle.id === selectedVehicleId) ??
    vehicles.find((vehicle) => vehicle.isPrimary) ??
    vehicles[0];

  useEffect(() => {
    if (vehicles.length === 0) return;
    if (!selectedVehicleId || !vehicles.some((vehicle) => vehicle.id === selectedVehicleId)) {
      const primary = vehicles.find((vehicle) => vehicle.isPrimary) ?? vehicles[0];
      setSelectedVehicleId(primary.id);
    }
  }, [vehicles, selectedVehicleId]);

  useEffect(() => {
    // Check if user is doing this before notification (early = bonus)
    if (selectedVehicle?.lastVehicleCheckAt) {
      const last = new Date(selectedVehicle.lastVehicleCheckAt);
      const now = new Date();
      const daysSince = (now.getTime() - last.getTime()) / (1000 * 60 * 60 * 24);
      // Early means before 30 days since last check — i.e., they came proactively
      setIsEarly(daysSince < 28);
    } else {
      // First time ever — always gets bonus
      setIsEarly(true);
    }
  }, [selectedVehicle?.id, selectedVehicle?.lastVehicleCheckAt]);

  const allAnswered = checkItems.every((c) => answers[c.id] !== undefined && answers[c.id] !== null);

  const setAnswer = (id: string, value: boolean) => {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  };

  const calculateScore = () => {
    let score = 0;
    checkItems.forEach((check) => {
      const answer = answers[check.id];
      if (check.isRisk) {
        // "serious issue" = true means there IS a problem → penalty
        if (answer === false) score += 10; // no serious issue = good
      } else {
        if (answer === true) score += 10;
      }
    });
    return score; // max 80 from checks
  };

  const handleSubmit = async () => {
    if (!allAnswered) {
      Alert.alert(copy.incompleteTitle, copy.incompleteMessage);
      return;
    }

    const checkScore = calculateScore();
    const bonus = isEarly ? 20 : 0;
    const total = checkScore + bonus;
    setBonusPoints(bonus);

    try {
      const checkedAt = await saveVehicleCheck(user!.uid, answers, total, selectedVehicle ? {
        id: selectedVehicle.id,
        name: vehicleDisplayName(selectedVehicle),
        plateNumber: selectedVehicle.plateNumber,
      } : undefined);
      const nextVehicles = selectedVehicle
        ? vehicles.map((vehicle) => vehicle.id === selectedVehicle.id
          ? {
              ...vehicle,
              lastVehicleCheckAt: checkedAt,
              lastVehicleCheckScore: total,
              ...(answers.tires === true
                ? { lastTirePressureCheckAt: checkedAt.slice(0, 10), distanceSinceTireCheckKm: 0 }
                : {}),
            }
          : vehicle)
        : vehicles;
      updateUser({
        vehicles: nextVehicles,
        totalScore: (user?.totalScore || 0) + total,
      });
      setSubmitted(true);
      Animated.spring(successAnim, {
        toValue: 1,
        tension: 60,
        friction: 8,
        useNativeDriver: true,
      }).start();
    } catch (e) {
      Alert.alert('Error', copy.saveError);
    }
  };

  const getVehicleLabel = () => {
    if (selectedVehicle) return vehicleDisplayName(selectedVehicle);
    return 'Kendaraan Anda';
  };

  const YesNoButton = ({
    value, selected, onPress, isRisk,
  }: { value: boolean; selected: boolean; onPress: () => void; isRisk?: boolean }) => {
    const isYes = value === true;
    // For risk question, "Ya" = bad (red), "Tidak" = good (green)
    const positiveColor = isRisk ? (isYes ? '#EF4444' : successGreen) : (isYes ? successGreen : '#EF4444');
    const isActive = selected;

    return (
      <TouchableOpacity
        style={[
          styles.yesNoBtn,
          {
            backgroundColor: isActive ? positiveColor : (isDark ? '#2A2A2A' : '#F0F2F5'),
            borderColor: isActive ? positiveColor : borderColor,
          },
        ]}
        onPress={onPress}
        activeOpacity={0.8}
      >
        <Ionicons
          name={isYes ? 'checkmark' : 'close'}
          size={16}
          color={isActive ? '#FFF' : subText}
        />
        <Text style={[styles.yesNoText, { color: isActive ? '#FFF' : textColor }]}>
          {isYes ? t('yes') : t('no')}
        </Text>
      </TouchableOpacity>
    );
  };

  if (submitted) {
    const score = calculateScore();
    const problemItems = checkItems.filter((c) => {
      if (c.isRisk) return answers[c.id] === true;
      return answers[c.id] === false;
    });

    return (
      <View style={[styles.container, { backgroundColor: bg }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <ScrollView contentContainerStyle={styles.resultScroll} showsVerticalScrollIndicator={false}>
          <Animated.View
            style={[
              styles.resultCard,
              {
                backgroundColor: cardBg,
                transform: [{ scale: successAnim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }],
                opacity: successAnim,
              },
            ]}
          >
            {/* Big checkmark */}
            <View style={[styles.resultIcon, { backgroundColor: isDark ? '#0D2A1A' : '#DCFCE7' }]}>
              <Ionicons name="checkmark-circle" size={64} color={successGreen} />
            </View>

            <Text style={[styles.resultTitle, { color: textColor }]}>{copy.resultTitle}</Text>
            <Text style={[styles.resultSubtitle, { color: subText }]}>
              {getVehicleLabel()}
            </Text>

            {/* Score */}
            <View style={[styles.scoreRow, { backgroundColor: isDark ? '#0D2A1A' : '#F0FDF4', borderColor: isDark ? '#145A32' : '#86EFAC' }]}>
              <View style={styles.scoreItem}>
                <Text style={[styles.scoreValue, { color: successGreen }]}>{score}</Text>
                <Text style={[styles.scoreLabel, { color: subText }]}>{copy.checkPoints}</Text>
              </View>
              {bonusPoints > 0 && (
                <>
                  <View style={[styles.scoreDivider, { backgroundColor: isDark ? '#145A32' : '#86EFAC' }]} />
                  <View style={styles.scoreItem}>
                    <Text style={[styles.scoreValue, { color: '#F59E0B' }]}>+{bonusPoints}</Text>
                    <Text style={[styles.scoreLabel, { color: subText }]}>{copy.timelyBonus}</Text>
                  </View>
                </>
              )}
              <View style={[styles.scoreDivider, { backgroundColor: isDark ? '#145A32' : '#86EFAC' }]} />
              <View style={styles.scoreItem}>
                <Text style={[styles.scoreValue, { color: accent }]}>{score + bonusPoints}</Text>
                <Text style={[styles.scoreLabel, { color: subText }]}>{copy.totalPoints}</Text>
              </View>
            </View>

            {isEarly && (
              <View style={[styles.bonusBadge, { backgroundColor: isDark ? '#2D1E00' : '#FFFBEB', borderColor: isDark ? '#7A4F00' : '#FDE68A' }]}>
                <Ionicons name="star" size={16} color="#F59E0B" />
                <Text style={[styles.bonusText, { color: isDark ? '#FDE68A' : '#92400E' }]}>
                  {`${copy.bonusReason} +${bonusPoints}`}
                </Text>
              </View>
            )}

            {/* Problems found */}
            {problemItems.length > 0 && (
              <View style={[styles.problemSection, { backgroundColor: isDark ? '#2D1214' : '#FFF5F5', borderColor: isDark ? '#5A1A1A' : '#FECACA' }]}>
                <Text style={[styles.problemTitle, { color: '#EF4444' }]}>
                  {copy.needsAttention}
                </Text>
                {problemItems.map((item) => (
                  <View key={item.id} style={styles.problemItem}>
                    <Ionicons name="alert-circle" size={14} color="#EF4444" />
                    <Text style={[styles.problemText, { color: isDark ? '#FCA5A5' : '#B91C1C' }]}>
                      {item.label}
                    </Text>
                  </View>
                ))}
                <Text style={[styles.problemAdvice, { color: subText }]}>
                  {copy.problemAdvice}
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.doneBtn, { backgroundColor: accent }]}
              onPress={() => router.back()}
            >
              <Text style={styles.doneBtnText}>{t('done')}</Text>
            </TouchableOpacity>
          </Animated.View>
        </ScrollView>
      </View>
    );
  }

  const answeredCount = Object.keys(answers).filter((k) => answers[k] !== null).length;
  const progress = answeredCount / checkItems.length;

  return (
    <View style={[styles.container, { backgroundColor: bg }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={textColor} />
        </TouchableOpacity>
        <View>
          <Text style={[styles.headerTitle, { color: textColor }]}>{t('vehicleCheck')}</Text>
          <Text style={[styles.headerSubtitle, { color: subText }]}>{getVehicleLabel()}</Text>
        </View>
        <View style={[styles.progressBadge, { backgroundColor: isDark ? '#1A2A3A' : '#EBF4FF' }]}>
          <Text style={[styles.progressBadgeText, { color: accent }]}>
            {answeredCount}/{checkItems.length}
          </Text>
        </View>
      </View>

      {/* Progress bar */}
      <View style={[styles.progressBarBg, { backgroundColor: isDark ? '#333' : '#E5E7EB' }]}>
        <View style={[styles.progressBarFill, { width: `${progress * 100}%`, backgroundColor: accent }]} />
      </View>

      {isEarly && (
        <View style={[styles.earlyBanner, { backgroundColor: isDark ? '#2D1E00' : '#FFFBEB' }]}>
          <Ionicons name="star" size={16} color="#F59E0B" />
          <Text style={[styles.earlyBannerText, { color: isDark ? '#FDE68A' : '#92400E' }]}>
          {copy.earlyBonus}
          </Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionNote, { color: subText }]}>
          {copy.sectionNote}
        </Text>

        {vehicles.length > 0 && (
          <View style={styles.vehiclePickerSection}>
            <Text style={[styles.vehiclePickerTitle, { color: textColor }]}>{copy.checkedVehicle}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vehiclePickerRail}>
              {vehicles.map((vehicle) => {
                const selected = selectedVehicle?.id === vehicle.id;
                return (
                  <TouchableOpacity
                    key={vehicle.id}
                    style={[
                      styles.vehicleOptionCard,
                      {
                        backgroundColor: selected ? (isDark ? '#102A43' : '#EBF4FF') : cardBg,
                        borderColor: selected ? accent : borderColor,
                      },
                    ]}
                    activeOpacity={0.82}
                    onPress={() => setSelectedVehicleId(vehicle.id)}
                  >
                    <View style={[styles.vehicleOptionIcon, { backgroundColor: selected ? accent : (isDark ? '#2A2A2A' : '#F0F2F5') }]}>
                      <Ionicons name="car" size={18} color={selected ? '#FFF' : accent} />
                    </View>
                    <Text style={[styles.vehicleOptionName, { color: textColor }]} numberOfLines={1}>
                      {vehicleDisplayName(vehicle)}
                    </Text>
                    <Text style={[styles.vehicleOptionMeta, { color: subText }]} numberOfLines={1}>
                      {[vehicle.category, vehicle.plateNumber].filter(Boolean).join(' - ') || t('vehicle')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {selectedVehicle && (
          <View style={[styles.maintenanceCard, { backgroundColor: cardBg, borderColor }]}>
            <View style={styles.maintenanceHeader}>
              <Ionicons name="construct" size={18} color={accent} />
              <Text style={[styles.maintenanceTitle, { color: textColor }]}>{copy.vehicleDashboard}</Text>
            </View>
            <View style={styles.kmDashboardGrid}>
              {getVehicleMaintenanceItems(selectedVehicle).map((item) => {
                const danger = item.isOverdue;
                const warning = item.isNear;
                return (
                  <View
                    key={item.key}
                    style={[
                      styles.kmDashboardCard,
                      {
                        backgroundColor: danger
                          ? (isDark ? '#2D1214' : '#FFF5F5')
                          : warning
                            ? (isDark ? '#2D1E00' : '#FFFBEB')
                            : (isDark ? '#16231A' : '#F0FDF4'),
                      },
                    ]}
                  >
                    <Text style={[styles.kmDashboardLabel, { color: subText }]} numberOfLines={1}>
                      {t(maintenanceLabelKey(item.key))}
                    </Text>
                    <Text style={[
                      styles.kmDashboardValue,
                      { color: danger ? '#EF4444' : warning ? '#F59E0B' : successGreen },
                    ]}>
                      {item.remainingKm <= 0 ? `${Math.abs(item.remainingKm)} km` : `${item.remainingKm} km`}
                    </Text>
                    <Text style={[styles.kmDashboardSub, { color: subText }]}>
                      {item.remainingKm <= 0 ? copy.overdue : copy.kmRemaining}
                    </Text>
                  </View>
                );
              })}
            </View>
            <View style={[styles.maintenanceDivider, { backgroundColor: borderColor }]} />
            {[
              [copy.service, formatDate(selectedVehicle.lastServiceAt, language, copy.notSet), nextDue(selectedVehicle.lastServiceAt, 180, language, copy.notSet)],
              [copy.oil, formatDate(selectedVehicle.lastOilChangeAt, language, copy.notSet), nextDue(selectedVehicle.lastOilChangeAt, 90, language, copy.notSet)],
              [copy.tireCheck, formatDate(selectedVehicle.lastTirePressureCheckAt, language, copy.notSet), nextDue(selectedVehicle.lastTirePressureCheckAt, 14, language, copy.notSet)],
            ].map(([label, last, next]) => (
              <View key={label} style={styles.maintenanceRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.maintenanceLabel, { color: subText }]}>{label}</Text>
                  <Text style={[styles.maintenanceValue, { color: textColor }]}>{last}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.maintenanceLabel, { color: subText }]}>{copy.next}</Text>
                  <Text style={[styles.maintenanceDue, { color: accent }]}>{next}</Text>
                </View>
              </View>
            ))}
            <View style={[styles.psiRow, { borderTopColor: borderColor }]}>
              <Text style={[styles.psiMeta, { color: subText }]}>{copy.tirePressure}</Text>
              <Text style={[styles.psiMetaValue, { color: textColor }]}>
                {`${selectedVehicle.currentTirePsi ? `${selectedVehicle.currentTirePsi} PSI` : copy.notSet} / ${selectedVehicle.recommendedTirePsi ? `${selectedVehicle.recommendedTirePsi} PSI ${copy.recommended}` : copy.recommendationMissing}`}
              </Text>
            </View>
          </View>
        )}

        {checkItems.map((check, index) => {
          const answered = answers[check.id] !== undefined && answers[check.id] !== null;
          return (
            <View
              key={check.id}
              style={[
                styles.checkCard,
                {
                  backgroundColor: cardBg,
                  borderColor: answered ? (isDark ? '#1E4070' : '#BFDBFE') : borderColor,
                  borderWidth: answered ? 1.5 : 1,
                },
              ]}
            >
              <View style={styles.checkHeader}>
                <View style={[styles.checkIconBox, {
                  backgroundColor: check.isRisk
                    ? (isDark ? '#2D1214' : '#FFF5F5')
                    : (isDark ? '#1A2A3A' : '#EBF4FF'),
                }]}>
                  <Ionicons
                    name={check.icon as any}
                    size={20}
                    color={check.isRisk ? '#EF4444' : accent}
                  />
                </View>
                <Text style={[styles.checkLabel, { color: textColor }]}>
                  {index + 1}. {check.label}
                </Text>
              </View>
              <View style={styles.yesNoBtnRow}>
                <YesNoButton
                  value={true}
                  selected={answers[check.id] === true}
                  onPress={() => setAnswer(check.id, true)}
                  isRisk={check.isRisk}
                />
                <YesNoButton
                  value={false}
                  selected={answers[check.id] === false}
                  onPress={() => setAnswer(check.id, false)}
                  isRisk={check.isRisk}
                />
              </View>
            </View>
          );
        })}

        <TouchableOpacity
          style={[
            styles.submitBtn,
            {
              backgroundColor: allAnswered ? accent : (isDark ? '#333' : '#D1D5DB'),
              opacity: allAnswered ? 1 : 0.7,
            },
          ]}
          onPress={handleSubmit}
          disabled={!allAnswered}
        >
          <Ionicons name="checkmark-circle" size={20} color={allAnswered ? '#FFF' : subText} />
          <Text style={[styles.submitBtnText, { color: allAnswered ? '#FFF' : subText }]}>
            {copy.submit}
          </Text>
        </TouchableOpacity>

        <View style={{ height: 32 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    paddingTop: (StatusBar.currentHeight || 44) + 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  headerSubtitle: { fontSize: 12, marginTop: 1 },
  progressBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  progressBadgeText: { fontSize: 13, fontWeight: '700' },
  progressBarBg: { height: 3 },
  progressBarFill: { height: 3 },
  earlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  earlyBannerText: { fontSize: 13, fontWeight: '600' },
  scrollContent: { padding: 16 },
  sectionNote: { fontSize: 13, marginBottom: 16, lineHeight: 18 },
  vehiclePickerSection: { marginBottom: 14 },
  vehiclePickerTitle: { fontSize: 14, fontWeight: '800', marginBottom: 10 },
  vehiclePickerRail: { gap: 10, paddingRight: 16 },
  vehicleOptionCard: {
    width: 190,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
  },
  vehicleOptionIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  vehicleOptionName: { fontSize: 14, fontWeight: '800' },
  vehicleOptionMeta: { fontSize: 11, marginTop: 2, fontWeight: '600' },
  maintenanceCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  maintenanceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  maintenanceTitle: { fontSize: 14, fontWeight: '800' },
  kmDashboardGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  kmDashboardCard: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    minHeight: 82,
    justifyContent: 'space-between',
  },
  kmDashboardLabel: { fontSize: 10, fontWeight: '800' },
  kmDashboardValue: { fontSize: 17, fontWeight: '900', marginTop: 4 },
  kmDashboardSub: { fontSize: 9, fontWeight: '800' },
  maintenanceDivider: { height: StyleSheet.hairlineWidth, marginBottom: 6 },
  maintenanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
  },
  maintenanceLabel: { fontSize: 11, fontWeight: '700' },
  maintenanceValue: { fontSize: 13, fontWeight: '800', marginTop: 2 },
  maintenanceDue: { fontSize: 13, fontWeight: '900', marginTop: 2 },
  psiRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 6,
  },
  psiMeta: { fontSize: 11, fontWeight: '700' },
  psiMetaValue: { fontSize: 13, fontWeight: '800', marginTop: 2 },
  checkCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  checkHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 14 },
  checkIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  checkLabel: { fontSize: 14, fontWeight: '500', flex: 1, lineHeight: 20 },
  yesNoBtnRow: { flexDirection: 'row', gap: 10 },
  yesNoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  yesNoText: { fontSize: 14, fontWeight: '700' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
    borderRadius: 14,
    marginTop: 8,
  },
  submitBtnText: { fontSize: 16, fontWeight: '700' },
  // Result styles
  resultScroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  resultCard: {
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 6,
  },
  resultIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  resultTitle: { fontSize: 24, fontWeight: '800', marginBottom: 4 },
  resultSubtitle: { fontSize: 14, marginBottom: 20 },
  scoreRow: {
    flexDirection: 'row',
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
    overflow: 'hidden',
  },
  scoreItem: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  scoreValue: { fontSize: 28, fontWeight: '800' },
  scoreLabel: { fontSize: 11, marginTop: 2, textAlign: 'center' },
  scoreDivider: { width: 1, marginVertical: 10 },
  bonusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    width: '100%',
    marginBottom: 16,
  },
  bonusText: { fontSize: 13, fontWeight: '600', flex: 1 },
  problemSection: {
    width: '100%',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 20,
  },
  problemTitle: { fontSize: 14, fontWeight: '700', marginBottom: 10 },
  problemItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  problemText: { fontSize: 13, flex: 1, lineHeight: 18 },
  problemAdvice: { fontSize: 12, marginTop: 8, fontStyle: 'italic' },
  doneBtn: {
    width: '100%',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  doneBtnText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});
