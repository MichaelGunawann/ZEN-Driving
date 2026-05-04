// app/safety/vehicle.tsx
import { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Colors, Spacing, Radius, Typography } from '../../constants/theme';

const CHECKS = [
  { key: 'tires',  icon: 'ellipse',        labelKey: 'tiresOk' },
  { key: 'lights', icon: 'flashlight',     labelKey: 'lightsOk' },
  { key: 'brakes', icon: 'alert-circle',   labelKey: 'brakesOk' },
  { key: 'fuel',   icon: 'battery-charging', labelKey: 'fuelOk' },
] as const;

export default function VehicleCheckScreen() {
  const { t } = useTranslation();
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);

  const toggle = (key: string) =>
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }));

  const allPassed = CHECKS.every((c) => checks[c.key]);
  const anyFailed = submitted && !allPassed;

  if (submitted) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.resultContainer}>
          {allPassed ? (
            <>
              <View style={[styles.resultIcon, { backgroundColor: Colors.primary + '20' }]}>
                <Ionicons name="checkmark-circle" size={64} color={Colors.primary} />
              </View>
              <Text style={styles.resultTitle}>{t('vehicleSafe')}</Text>
              <Text style={styles.resultSubtitle}>Your vehicle is ready to drive safely.</Text>
              <TouchableOpacity style={styles.continueBtn} onPress={() => router.back()}>
                <Text style={styles.continueBtnText}>Continue</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={[styles.resultIcon, { backgroundColor: Colors.danger + '20' }]}>
                <Ionicons name="warning" size={64} color={Colors.danger} />
              </View>
              <Text style={[styles.resultTitle, { color: Colors.danger }]}>{t('vehicleWarning')}</Text>
              <Text style={styles.resultSubtitle}>{t('vehicleWarningMsg')}</Text>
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
        <Text style={styles.title}>{t('vehicleCheckTitle')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.subtitle}>Check each item before starting your drive</Text>

        {CHECKS.map((c) => (
          <TouchableOpacity
            key={c.key}
            style={[styles.checkItem, checks[c.key] && styles.checkItemActive]}
            onPress={() => toggle(c.key)}
          >
            <View style={[styles.checkIcon, { backgroundColor: checks[c.key] ? Colors.primary + '20' : Colors.surface }]}>
              <Ionicons
                name={c.icon as any}
                size={24}
                color={checks[c.key] ? Colors.primary : Colors.textSecondary}
              />
            </View>
            <Text style={[styles.checkLabel, checks[c.key] && { color: Colors.textPrimary }]}>
              {t(c.labelKey)}
            </Text>
            <View style={[styles.checkbox, checks[c.key] && styles.checkboxChecked]}>
              {checks[c.key] && <Ionicons name="checkmark" size={14} color={Colors.textOnPrimary} />}
            </View>
          </TouchableOpacity>
        ))}

        <TouchableOpacity style={styles.submitBtn} onPress={() => setSubmitted(true)}>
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
  scroll: { padding: Spacing.xl, gap: Spacing.md },
  subtitle: { fontSize: Typography.sm, color: Colors.textSecondary, marginBottom: Spacing.sm },

  checkItem: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    padding: Spacing.lg, borderWidth: 1, borderColor: Colors.border,
  },
  checkItemActive: { borderColor: Colors.primary + '60' },
  checkIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  checkLabel: { flex: 1, fontSize: Typography.md, color: Colors.textSecondary },
  checkbox: {
    width: 24, height: 24, borderRadius: 12,
    borderWidth: 2, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: Colors.primary, borderColor: Colors.primary },

  submitBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.lg,
  },
  submitBtnText: { color: Colors.textOnPrimary, fontWeight: '800', fontSize: Typography.md },

  resultContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.lg },
  resultIcon: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center' },
  resultTitle: { fontSize: Typography.xxl, fontWeight: '800', color: Colors.textPrimary, textAlign: 'center' },
  resultSubtitle: { fontSize: Typography.md, color: Colors.textSecondary, textAlign: 'center' },
  continueBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    paddingVertical: Spacing.lg, paddingHorizontal: Spacing.xxxl,
    marginTop: Spacing.md,
  },
  continueBtnText: { color: Colors.textOnPrimary, fontWeight: '800', fontSize: Typography.md },
});
