// app/safety/driver.tsx
import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Colors, Spacing, Radius, Typography } from '../../constants/theme';

function ScaleSelector({
  value, onChange, label,
}: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <View style={scaleStyles.container}>
      <Text style={scaleStyles.label}>{label}</Text>
      <View style={scaleStyles.row}>
        {[1, 2, 3, 4, 5].map((n) => (
          <TouchableOpacity
            key={n}
            style={[scaleStyles.btn, value === n && scaleStyles.btnActive]}
            onPress={() => onChange(n)}
          >
            <Text style={[scaleStyles.btnText, value === n && scaleStyles.btnTextActive]}>{n}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const scaleStyles = StyleSheet.create({
  container: {
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    padding: Spacing.lg, borderWidth: 1, borderColor: Colors.border, gap: Spacing.md,
  },
  label: { fontSize: Typography.md, color: Colors.textPrimary, lineHeight: 22 },
  row: { flexDirection: 'row', gap: Spacing.sm },
  btn: {
    flex: 1, height: 44, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  btnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  btnText: { fontWeight: '700', fontSize: Typography.md, color: Colors.textMuted },
  btnTextActive: { color: Colors.textOnPrimary },
});

export default function DriverCheckScreen() {
  const { t } = useTranslation();
  const [fatigue, setFatigue] = useState(0);
  const [mood, setMood] = useState(0);
  const [submitted, setSubmitted] = useState(false);

  // Safe to drive: fatigue ≤ 2 AND mood ≥ 3
  const isSafe = fatigue > 0 && mood > 0 && fatigue <= 2 && mood >= 3;
  const canSubmit = fatigue > 0 && mood > 0;

  if (submitted) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.resultContainer}>
          {isSafe ? (
            <>
              <View style={[styles.resultIcon, { backgroundColor: Colors.primary + '20' }]}>
                <Ionicons name="checkmark-circle" size={64} color={Colors.primary} />
              </View>
              <Text style={styles.resultTitle}>{t('driverSafe')}</Text>
              <Text style={styles.resultSubtitle}>You're alert and in good condition to drive.</Text>
              <TouchableOpacity style={styles.continueBtn} onPress={() => router.back()}>
                <Text style={styles.continueBtnText}>Continue</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={[styles.resultIcon, { backgroundColor: Colors.danger + '20' }]}>
                <Ionicons name="warning" size={64} color={Colors.danger} />
              </View>
              <Text style={[styles.resultTitle, { color: Colors.danger }]}>{t('driverWarning')}</Text>
              <Text style={styles.resultSubtitle}>{t('driverWarningMsg')}</Text>
              <TouchableOpacity
                style={[styles.continueBtn, { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border }]}
                onPress={() => setSubmitted(false)}
              >
                <Text style={[styles.continueBtnText, { color: Colors.textPrimary }]}>Go Back</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('driverCheckTitle')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.subtitle}>Answer honestly — this helps keep you safe on the road.</Text>

        <ScaleSelector value={fatigue} onChange={setFatigue} label={t('fatigueLevel')} />
        <ScaleSelector value={mood} onChange={setMood} label={t('moodLevel')} />

        {/* Guide */}
        <View style={styles.guideCard}>
          <Text style={styles.guideTitle}>How to answer</Text>
          <Text style={styles.guideText}>• Fatigue 1–2 = you're good to drive</Text>
          <Text style={styles.guideText}>• Fatigue 3+ = consider resting first</Text>
          <Text style={styles.guideText}>• Mood 3–5 = you're in a good state</Text>
          <Text style={styles.guideText}>• Mood 1–2 = stress can impair driving</Text>
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, !canSubmit && { opacity: 0.4 }]}
          onPress={() => setSubmitted(true)}
          disabled={!canSubmit}
        >
          <Text style={styles.submitBtnText}>Submit Check</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: Typography.lg, fontWeight: '700', color: Colors.textPrimary },
  scroll: { padding: Spacing.xl, gap: Spacing.lg },
  subtitle: { fontSize: Typography.sm, color: Colors.textSecondary },

  guideCard: {
    backgroundColor: Colors.info + '10', borderRadius: Radius.md,
    padding: Spacing.lg, borderWidth: 1, borderColor: Colors.info + '30', gap: Spacing.xs,
  },
  guideTitle: { fontSize: Typography.sm, fontWeight: '700', color: Colors.info, marginBottom: 4 },
  guideText: { fontSize: Typography.sm, color: Colors.textSecondary },

  submitBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center',
  },
  submitBtnText: { color: Colors.textOnPrimary, fontWeight: '800', fontSize: Typography.md },

  resultContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.lg },
  resultIcon: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center' },
  resultTitle: { fontSize: Typography.xxl, fontWeight: '800', color: Colors.textPrimary, textAlign: 'center' },
  resultSubtitle: { fontSize: Typography.md, color: Colors.textSecondary, textAlign: 'center' },
  continueBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    paddingVertical: Spacing.lg, paddingHorizontal: Spacing.xxxl, marginTop: Spacing.md,
  },
  continueBtnText: { color: Colors.textOnPrimary, fontWeight: '800', fontSize: Typography.md },
});
