import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Animated,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useStore } from '../../hooks/useStore';

type KssScore = number | null;
type TiredLevel = 'energetic' | 'normal' | 'tired' | null;
type EmotionLevel = 'calm' | 'uneasy' | 'stressed' | null;
type PhoneFocus = 'away' | 'reminder' | 'distracted' | null;

type ReadinessLevel = 'siap' | 'perlu-perhatian' | 'risiko-tinggi';

interface DriverCheckResult {
  level: ReadinessLevel;
  title: string;
  message: string;
  color: string;
  icon: string;
  bgColor: string;
  bgColorDark: string;
  canDrive: boolean;
}

const READINESS_CONFIG: Record<ReadinessLevel, DriverCheckResult> = {
  siap: {
    level: 'siap',
    title: 'Siap Berkendara',
    message: 'Kondisi Anda sangat baik untuk berkendara. Tetap waspada dan patuhi aturan lalu lintas ya!',
    color: '#22C55E',
    icon: 'checkmark-circle',
    bgColor: '#F0FDF4',
    bgColorDark: '#0D2A1A',
    canDrive: true,
  },
  'perlu-perhatian': {
    level: 'perlu-perhatian',
    title: 'Perlu Perhatian',
    message: 'Kondisi Anda cukup untuk berkendara, namun harap berhati-hati. Pertimbangkan untuk beristirahat sebentar jika merasa tidak fit.',
    color: '#F59E0B',
    icon: 'warning',
    bgColor: '#FFFBEB',
    bgColorDark: '#2D1E00',
    canDrive: true,
  },
  'risiko-tinggi': {
    level: 'risiko-tinggi',
    title: 'Risiko Tinggi untuk Berkendara',
    message: 'Kondisi Anda saat ini tidak ideal untuk berkendara. Kami sangat menyarankan Anda untuk tidak mengemudi demi keselamatan Anda dan pengguna jalan lain.',
    color: '#EF4444',
    icon: 'close-circle',
    bgColor: '#FFF5F5',
    bgColorDark: '#2D1214',
    canDrive: false,
  },
};

function calculateReadiness(
  kssScore: KssScore,
  isTired: boolean | null,
  isEmotional: boolean | null,
  noPhone: boolean | null
): ReadinessLevel {
  let riskScore = 0;

  if ((kssScore ?? 0) >= 8) riskScore += 4;
  else if ((kssScore ?? 0) >= 6) riskScore += 3;
  else if ((kssScore ?? 0) >= 4) riskScore += 1;

  if (isTired === true) riskScore += 2;
  if (isEmotional === true) riskScore += 2;
  if (noPhone === false) riskScore += 1;

  if (riskScore >= 4) return 'risiko-tinggi';
  if (riskScore >= 2) return 'perlu-perhatian';
  return 'siap';
}

export default function DriverCheckScreen() {
  const { isDark } = useTheme();
  const { user } = useStore();

  const [kssScore, setKssScore] = useState<KssScore>(null);
  const [tiredLevel, setTiredLevel] = useState<TiredLevel>(null);
  const [emotionLevel, setEmotionLevel] = useState<EmotionLevel>(null);
  const [phoneFocus, setPhoneFocus] = useState<PhoneFocus>(null);
  const [result, setResult] = useState<DriverCheckResult | null>(null);

  const resultAnim = useRef(new Animated.Value(0)).current;

  const bg = isDark ? '#121212' : '#F5F7FA';
  const cardBg = isDark ? '#1E1E1E' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#1A1A2E';
  const subText = isDark ? '#9E9E9E' : '#666';
  const borderColor = isDark ? '#333' : '#E8E8E8';
  const accent = '#2E7CF6';

  const allAnswered =
    kssScore !== null &&
    tiredLevel !== null &&
    emotionLevel !== null &&
    phoneFocus !== null;
  const kssOptions = [
    'Sangat segar', 'Segar', 'Waspada', 'Agak lelah', 'Mulai mengantuk',
    'Sulit fokus', 'Mengantuk', 'Sangat mengantuk', 'Hampir tertidur',
  ];
  const isTired = tiredLevel === 'tired';
  const isEmotional = emotionLevel !== null && emotionLevel !== 'calm';
  const noPhone = phoneFocus === 'away';

  const handleSubmit = () => {
    if (!allAnswered) return;
    const level = calculateReadiness(kssScore, isTired, isEmotional, noPhone);
    const res = READINESS_CONFIG[level];
    setResult(res);
    Animated.spring(resultAnim, {
      toValue: 1,
      tension: 60,
      friction: 8,
      useNativeDriver: true,
    }).start();
  };

  const handleProceed = () => {
    router.back();
  };

  const handleCancel = () => {
    router.back();
  };

  // Option button component
  const OptionBtn = ({
    label, selected, onPress, icon, color,
  }: {
    label: string;
    selected: boolean;
    onPress: () => void;
    icon?: string;
    color?: string;
  }) => {
    const activeColor = color || accent;
    return (
      <TouchableOpacity
        style={[
          styles.optionBtn,
          {
            backgroundColor: selected ? activeColor : (isDark ? '#2A2A2A' : '#F0F2F5'),
            borderColor: selected ? activeColor : borderColor,
          },
        ]}
        onPress={onPress}
        activeOpacity={0.8}
      >
        {icon && (
          <Ionicons
            name={icon as any}
            size={16}
            color={selected ? '#FFF' : subText}
          />
        )}
        <Text style={[styles.optionText, { color: selected ? '#FFF' : textColor }]}>
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  const YesNo = ({
    value, onYes, onNo, yesColor, noColor,
  }: {
    value: boolean | null;
    onYes: () => void;
    onNo: () => void;
    yesColor?: string;
    noColor?: string;
  }) => (
    <View style={styles.yesNoRow}>
      <TouchableOpacity
        style={[
          styles.yesNoBtn,
          {
            backgroundColor: value === true ? (yesColor || '#EF4444') : (isDark ? '#2A2A2A' : '#F0F2F5'),
            borderColor: value === true ? (yesColor || '#EF4444') : borderColor,
          },
        ]}
        onPress={onYes}
        activeOpacity={0.8}
      >
        <Ionicons name="checkmark" size={16} color={value === true ? '#FFF' : subText} />
        <Text style={[styles.yesNoText, { color: value === true ? '#FFF' : textColor }]}>Ya</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[
          styles.yesNoBtn,
          {
            backgroundColor: value === false ? (noColor || '#22C55E') : (isDark ? '#2A2A2A' : '#F0F2F5'),
            borderColor: value === false ? (noColor || '#22C55E') : borderColor,
          },
        ]}
        onPress={onNo}
        activeOpacity={0.8}
      >
        <Ionicons name="close" size={16} color={value === false ? '#FFF' : subText} />
        <Text style={[styles.yesNoText, { color: value === false ? '#FFF' : textColor }]}>Tidak</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: bg }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={textColor} />
        </TouchableOpacity>
        <View>
          <Text style={[styles.headerTitle, { color: textColor }]}>Cek Kondisi Pengemudi</Text>
          <Text style={[styles.headerSubtitle, { color: subText }]}>Sebelum berkendara</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {/* Greeting */}
        <View style={[styles.greetingCard, { backgroundColor: isDark ? '#1A2A3A' : '#EBF4FF', borderColor: isDark ? '#1E4070' : '#BFDBFE' }]}>
          <Ionicons name="sunny" size={22} color={accent} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.greetingTitle, { color: accent }]}>
              Halo, {user?.name?.split(' ')[0] || 'Pengemudi'}!
            </Text>
            <Text style={[styles.greetingText, { color: isDark ? '#7BB8F8' : '#1E4070' }]}>
              Mengakui rasa lelah bukanlah kelemahan, melainkan tindakan bijak seorang pengemudi. Yuk, isi dengan jujur.
            </Text>
          </View>
        </View>

        {/* Q1: KSS */}
        <View style={[styles.questionCard, { backgroundColor: cardBg, borderColor }]}>
          <View style={styles.questionHeader}>
            <View style={[styles.qNumber, { backgroundColor: accent }]}>
              <Text style={styles.qNumberText}>1</Text>
            </View>
            <Text style={[styles.questionText, { color: textColor }]}>Seberapa mengantuk Anda sekarang?</Text>
          </View>
          <View style={styles.kssGrid}>
            {kssOptions.map((label, index) => {
              const value = index + 1;
              const selected = kssScore === value;
              const tone = value >= 7 ? '#EF4444' : value >= 5 ? '#F59E0B' : '#22C55E';
              return (
                <TouchableOpacity
                  key={value}
                  style={[
                    styles.kssBtn,
                    {
                      backgroundColor: selected ? tone : (isDark ? '#2A2A2A' : '#F0F2F5'),
                      borderColor: selected ? tone : borderColor,
                    },
                  ]}
                  activeOpacity={0.82}
                  onPress={() => setKssScore(value)}
                >
                  <Text style={[styles.kssNumber, { color: selected ? '#FFF' : textColor }]}>{value}</Text>
                  <Text style={[styles.kssDesc, { color: selected ? '#FFF' : subText }]} numberOfLines={2}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        {/* Q2: Tired */}
        <View style={[styles.questionCard, { backgroundColor: cardBg, borderColor }]}>
          <View style={styles.questionHeader}>
            <View style={[styles.qNumber, { backgroundColor: accent }]}>
              <Text style={styles.qNumberText}>2</Text>
            </View>
            <Text style={[styles.questionText, { color: textColor }]}>
              Apakah Anda merasa lelah?
            </Text>
          </View>
          <View style={styles.optionsRow}>
            <OptionBtn label="⚡ Bertenaga" selected={tiredLevel === 'energetic'} onPress={() => setTiredLevel('energetic')} color="#22C55E" />
            <OptionBtn label="🙂 Normal" selected={tiredLevel === 'normal'} onPress={() => setTiredLevel('normal')} color={accent} />
            <OptionBtn label="🥱 Lelah" selected={tiredLevel === 'tired'} onPress={() => setTiredLevel('tired')} color="#EF4444" />
          </View>
        </View>

        {/* Q3: Emotional */}
        <View style={[styles.questionCard, { backgroundColor: cardBg, borderColor }]}>
          <View style={styles.questionHeader}>
            <View style={[styles.qNumber, { backgroundColor: accent }]}>
              <Text style={styles.qNumberText}>3</Text>
            </View>
            <Text style={[styles.questionText, { color: textColor }]}>
              Apakah Anda sedang dalam kondisi emosional tidak stabil (marah/stres)?
            </Text>
          </View>
          <View style={styles.optionsRow}>
            <OptionBtn label="😌 Tenang" selected={emotionLevel === 'calm'} onPress={() => setEmotionLevel('calm')} color="#22C55E" />
            <OptionBtn label="😟 Gelisah" selected={emotionLevel === 'uneasy'} onPress={() => setEmotionLevel('uneasy')} color="#F59E0B" />
            <OptionBtn label="😠 Stres" selected={emotionLevel === 'stressed'} onPress={() => setEmotionLevel('stressed')} color="#EF4444" />
          </View>
        </View>

        {/* Q4: No phone */}
        <View style={[styles.questionCard, { backgroundColor: cardBg, borderColor }]}>
          <View style={styles.questionHeader}>
            <View style={[styles.qNumber, { backgroundColor: accent }]}>
              <Text style={styles.qNumberText}>4</Text>
            </View>
            <Text style={[styles.questionText, { color: textColor }]}>
              Apakah Anda siap untuk tidak menggunakan HP selama berkendara?
            </Text>
          </View>
          <View style={styles.optionsRow}>
            <OptionBtn label="📵 HP disimpan" selected={phoneFocus === 'away'} onPress={() => setPhoneFocus('away')} color="#22C55E" />
            <OptionBtn label="🔕 Perlu diingatkan" selected={phoneFocus === 'reminder'} onPress={() => setPhoneFocus('reminder')} color="#F59E0B" />
            <OptionBtn label="📱 Mudah cek HP" selected={phoneFocus === 'distracted'} onPress={() => setPhoneFocus('distracted')} color="#EF4444" />
          </View>
        </View>

        {/* Submit */}
        {!result && (
          <TouchableOpacity
            style={[
              styles.submitBtn,
              { backgroundColor: allAnswered ? accent : (isDark ? '#333' : '#D1D5DB') },
            ]}
            onPress={handleSubmit}
            disabled={!allAnswered}
          >
            <Ionicons name="analytics" size={20} color={allAnswered ? '#FFF' : subText} />
            <Text style={[styles.submitBtnText, { color: allAnswered ? '#FFF' : subText }]}>
              Cek Kondisi Saya
            </Text>
          </TouchableOpacity>
        )}

        {/* Result Card */}
        {result && (
          <Animated.View
            style={[
              styles.resultCard,
              {
                backgroundColor: isDark ? result.bgColorDark : result.bgColor,
                borderColor: result.color,
                opacity: resultAnim,
                transform: [{ scale: resultAnim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) }],
              },
            ]}
          >
            {/* Result icon */}
            <View style={styles.resultIconRow}>
              <Ionicons name={result.icon as any} size={48} color={result.color} />
            </View>

            <Text style={[styles.resultTitle, { color: result.color }]}>{result.title}</Text>
            <Text style={[styles.resultMessage, { color: isDark ? '#CCC' : '#444' }]}>
              {result.message}
            </Text>

            {/* Tips based on answers */}
            {((kssScore ?? 0) >= 5 || isTired) && (
              <View style={[styles.tipItem, { backgroundColor: isDark ? '#1E1E1E' : '#FFF' }]}>
                <Ionicons name="bed" size={16} color="#6366F1" />
                <Text style={[styles.tipText, { color: textColor }]}>
                  Tidur 15-20 menit dapat membantu meningkatkan kewaspadaan
                </Text>
              </View>
            )}
            {isEmotional && (
              <View style={[styles.tipItem, { backgroundColor: isDark ? '#1E1E1E' : '#FFF' }]}>
                <Ionicons name="heart" size={16} color="#EC4899" />
                <Text style={[styles.tipText, { color: textColor }]}>
                  Tarik napas dalam, atau dengarkan musik yang menenangkan sebelum berkendara
                </Text>
              </View>
            )}

            <View style={styles.resultActions}>
              {result.canDrive ? (
                <>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: result.color }]}
                    onPress={handleProceed}
                  >
                    <Ionicons name="car" size={18} color="#FFF" />
                    <Text style={styles.actionBtnText}>Mulai Berkendara</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#EF4444' }]}
                    onPress={handleCancel}
                  >
                    <Ionicons name="home" size={18} color="#FFF" />
                    <Text style={styles.actionBtnText}>Kembali ke Beranda</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionBtnOutline, { borderColor: result.color }]}
                    onPress={handleProceed}
                  >
                    <Text style={[styles.actionBtnOutlineText, { color: result.color }]}>
                      Tetap Lanjut (risiko sendiri)
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </Animated.View>
        )}

        <View style={{ height: 40 }} />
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
  scrollContent: { padding: 16 },
  greetingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
  },
  greetingTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  greetingText: { fontSize: 13, lineHeight: 18 },
  questionCard: {
    borderRadius: 16,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  questionHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 14 },
  qNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  qNumberText: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  questionText: { fontSize: 15, fontWeight: '600', flex: 1, lineHeight: 22 },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kssGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kssBtn: {
    width: '31.5%',
    minHeight: 66,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  kssNumber: { fontSize: 17, fontWeight: '900', marginBottom: 2 },
  kssDesc: { fontSize: 10, fontWeight: '800', textAlign: 'center', lineHeight: 13 },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  optionText: { fontSize: 14, fontWeight: '600' },
  yesNoRow: { flexDirection: 'row', gap: 10 },
  yesNoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  yesNoText: { fontSize: 15, fontWeight: '700' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
    borderRadius: 14,
    marginTop: 4,
    marginBottom: 16,
  },
  submitBtnText: { fontSize: 16, fontWeight: '700' },
  resultCard: {
    borderRadius: 20,
    padding: 24,
    borderWidth: 2,
    marginBottom: 16,
  },
  resultIconRow: { alignItems: 'center', marginBottom: 12 },
  resultTitle: { fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  resultMessage: { fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: 16 },
  tipItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
  },
  tipText: { fontSize: 13, flex: 1, lineHeight: 18 },
  resultActions: { marginTop: 8, gap: 10 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  actionBtnText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  actionBtnOutline: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  actionBtnOutlineText: { fontSize: 14, fontWeight: '600' },
});
