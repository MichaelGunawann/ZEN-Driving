// app/(tabs)/records.tsx
import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import { getDriveSessions } from '../../services/firebase';
import { Spacing, Radius, Typography } from '../../constants/theme';

interface Session {
  id: string;
  date: string;
  score: number;
  distance: number;
  speedingEvents: number;
  aggressiveEvents: number;
  startTime: number;
  endTime: number;
}

// ── Date helpers (no date-fns needed) ────────────────────────────────────────
const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function parseDate(iso: string): Date {
  return new Date(iso);
}

function formatMonthYear(iso: string): string {
  const d = parseDate(iso + '-01');
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function formatTripDate(iso: string): string {
  const d = parseDate(iso);
  const day = DAYS[d.getDay()];
  const dd = String(d.getDate()).padStart(2, '0');
  const mon = MONTHS[d.getMonth()].slice(0, 3);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day}, ${dd} ${mon} · ${hh}:${mm}`;
}

function getMonthKey(iso: string): string {
  return iso.slice(0, 7); // "yyyy-MM"
}

function formatMonthLabel(key: string): string {
  return formatMonthYear(key);
}

// ─────────────────────────────────────────────────────────────────────────────

function groupByMonth(sessions: Session[]) {
  const map: Record<string, Session[]> = {};
  sessions.forEach((s) => {
    const key = getMonthKey(s.date);
    if (!map[key]) map[key] = [];
    map[key].push(s);
  });
  return map;
}

function totalPoints(sessions: Session[]) {
  if (!sessions.length) return 0;
  return Math.round(sessions.reduce((a, s) => a + (s.score ?? 0), 0));
}

function pointColor(points: number, colors: any) {
  return points >= 0 ? colors.primary : colors.danger;
}

function incidentDensity(sessions: Session[]) {
  const km = sessions.reduce((a, s) => a + (s.distance ?? 0), 0);
  const incidents = sessions.reduce((a, s) => a + (s.speedingEvents ?? 0) + (s.aggressiveEvents ?? 0), 0);
  if (km <= 0) return incidents;
  return Number(((incidents / km) * 100).toFixed(1));
}

function behaviorLabel(points: number, incidentsPer100Km: number, t: (key: string) => string) {
  if (incidentsPer100Km === 0 && points > 0) return t('drivingConditionClean');
  if (points >= 0 && incidentsPer100Km <= 2) return t('drivingConditionStable');
  return t('drivingConditionRisky');
}

function PointsBar({ points, maxAbs, colors }: { points: number; maxAbs: number; colors: any }) {
  const width = Math.min(50, (Math.abs(points) / Math.max(1, maxAbs)) * 50);
  const style = points >= 0
    ? { left: '50%' as any, width: `${width}%` as any }
    : { right: '50%' as any, width: `${width}%` as any };
  return (
    <View style={[barStyles.container, { backgroundColor: colors.border }]}>
      <View style={[barStyles.midline, { backgroundColor: colors.textMuted }]} />
      <View style={[barStyles.fill, style, { backgroundColor: pointColor(points, colors) }]} />
    </View>
  );
}
const barStyles = StyleSheet.create({
  container: { height: 8, borderRadius: 4, overflow: 'hidden', flex: 1 },
  midline: { position: 'absolute', left: '50%', width: 1, height: '100%', opacity: 0.6 },
  fill: { position: 'absolute', top: 0, height: '100%', borderRadius: 4 },
});

function MiniChart({ sessions, colors }: { sessions: Session[]; colors: any }) {
  const last6 = sessions.slice(0, 6).reverse();
  const maxAbs = Math.max(...last6.map((s) => Math.abs(s.score ?? 0)), 1);
  return (
    <View style={chartStyles.container}>
      {last6.map((s, i) => {
        const h = Math.max(4, (Math.abs(s.score ?? 0) / maxAbs) * 36);
        const isPositive = (s.score ?? 0) >= 0;
        return (
          <View key={i} style={chartStyles.barWrap}>
            <View style={chartStyles.barSlot}>
              <View style={[chartStyles.axis, { backgroundColor: colors.border }]} />
              <View
                style={[
                  chartStyles.bar,
                  {
                    height: h,
                    backgroundColor: pointColor(s.score ?? 0, colors),
                    bottom: isPositive ? 36 : undefined,
                    top: isPositive ? undefined : 36,
                  },
                ]}
              />
            </View>
            <Text style={[chartStyles.label, { color: colors.textMuted }]}>
              {s.date.slice(8, 10)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
const chartStyles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 92, marginVertical: Spacing.md },
  barWrap: { flex: 1, alignItems: 'center', gap: 4 },
  barSlot: { width: '100%', height: 72, position: 'relative', justifyContent: 'center' },
  axis: { position: 'absolute', left: 0, right: 0, top: 36, height: 1 },
  bar: { position: 'absolute', width: '100%', borderRadius: 4 },
  label: { fontSize: 9 },
});

export default function RecordsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const user = useStore((s) => s.user);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    getDriveSessions(user.uid, 1000)
      .then((data) => {
        setSessions(data as Session[]);
        const currentKey = new Date().toISOString().slice(0, 7);
        setExpandedMonth(currentKey);
      })
      .finally(() => setLoading(false));
  }, [user]);

  const grouped = groupByMonth(sessions);
  const months = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('drivingRecords')}</Text>
        {/* ✅ FIX: was {sessions.length}{' total trips'} — adjacent text nodes crash RN */}
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {`${sessions.length} total trips`}
        </Text>
      </View>

      {sessions.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="car-outline" size={56} color={colors.textMuted} />
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No drives recorded yet.</Text>
          <Text style={[styles.emptySubtext, { color: colors.textMuted }]}>
            Start your first drive to see records here.
          </Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {months.map((monthKey) => {
            const monthSessions = grouped[monthKey];
            const points = totalPoints(monthSessions);
            const density = incidentDensity(monthSessions);
            const isExpanded = expandedMonth === monthKey;
            const monthLabel = formatMonthLabel(monthKey);
            const totalKm = monthSessions.reduce((a, s) => a + (s.distance ?? 0), 0);
            const maxAbs = Math.max(...monthSessions.map((s) => Math.abs(s.score ?? 0)), 1);

            return (
              <View key={monthKey} style={[styles.monthCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>

                {/* Month header */}
                <TouchableOpacity
                  style={styles.monthHeader}
                  onPress={() => setExpandedMonth(isExpanded ? null : monthKey)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.monthLabel, { color: colors.textPrimary }]}>{monthLabel}</Text>
                    {/* ✅ FIX: was {monthSessions.length}{' trips · '}{totalKm.toFixed(1)}{' km'} */}
                    <Text style={[styles.monthMeta, { color: colors.textMuted }]}>
                      {`${monthSessions.length} trips · ${totalKm.toFixed(1)} km`}
                    </Text>
                  </View>
                  <View style={styles.avgScoreBadge}>
                    <Text style={[
                      styles.avgScoreText,
                      { color: pointColor(points, colors) },
                    ]} numberOfLines={1} adjustsFontSizeToFit>
                      {`${points >= 0 ? '+' : ''}${points}`}
                    </Text>
                    <Text style={[styles.avgScoreLabel, { color: colors.textMuted }]}>{t('points')}</Text>
                  </View>
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18} color={colors.textMuted}
                    style={{ marginLeft: Spacing.sm }}
                  />
                </TouchableOpacity>

                {isExpanded && (
                  <>
                    {/* Mini chart */}
                    <View style={styles.chartSection}>
                      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                        {t('pointsTrend')}
                      </Text>
                      <MiniChart sessions={monthSessions} colors={colors} />
                    </View>

                    {/* Month summary */}
                    <View style={[styles.summaryRow, { backgroundColor: colors.surfaceElevated }]}>
                      <View style={styles.summaryItem}>
                        <Text style={[styles.summaryValue, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
                          {`${points >= 0 ? '+' : ''}${points}`}
                        </Text>
                        <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
                          {t('totalPoints')}
                        </Text>
                      </View>
                      <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
                      <View style={styles.summaryItem}>
                        <Text style={[styles.summaryValue, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
                          {density}
                        </Text>
                        <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
                          {t('incidentsPer100Km')}
                        </Text>
                      </View>
                      <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
                      <View style={styles.summaryItem}>
                        <Text style={[styles.summaryValue, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
                          {totalKm.toFixed(1)}
                        </Text>
                        {/* ✅ FIX: was {'km total'} bare string — now plain text inside Text */}
                        <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>{t('kmTotal')}</Text>
                      </View>
                    </View>

                    {/* Trip list */}
                    <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: Spacing.md, paddingHorizontal: Spacing.lg }]}>
                      Trip history
                    </Text>
                    {monthSessions.map((s) => {
                      const scoreColor = pointColor(s.score ?? 0, colors);
                      const duration = s.endTime && s.startTime
                        ? Math.round((s.endTime - s.startTime) / 60000) : 0;
                      return (
                        <View key={s.id} style={[styles.tripRow, { borderTopColor: colors.border }]}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.tripDate, { color: colors.textPrimary }]}>
                              {formatTripDate(s.date)}
                            </Text>
                            <View style={styles.tripMeta}>
                              {/* ✅ FIX: was {(s.distance ?? 0).toFixed(1)}{' km'} */}
                              <Text style={[styles.tripMetaText, { color: colors.textSecondary }]}>
                                {`${(s.distance ?? 0).toFixed(1)} km`}
                              </Text>
                              <Text style={[styles.tripMetaDot, { color: colors.textMuted }]}>·</Text>
                              {/* ✅ FIX: was {duration}{' min'} */}
                              <Text style={[styles.tripMetaText, { color: colors.textSecondary }]}>
                                {`${duration} min`}
                              </Text>
                              {s.speedingEvents > 0 && (
                                <>
                                  <Text style={[styles.tripMetaDot, { color: colors.textMuted }]}>·</Text>
                                  {/* ✅ FIX: was {s.speedingEvents}{' speeding'} */}
                                  <Text style={[styles.tripMetaText, { color: colors.danger }]}>
                                    {`${s.speedingEvents} speeding`}
                                  </Text>
                                </>
                              )}
                            </View>
                            <View style={styles.scoreBarRow}>
                              <PointsBar points={s.score ?? 0} maxAbs={maxAbs} colors={colors} />
                              <Text style={[styles.tripScore, { color: scoreColor }]} numberOfLines={1} adjustsFontSizeToFit>
                                {`${(s.score ?? 0) >= 0 ? '+' : ''}${s.score ?? 0}`}
                              </Text>
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </>
                )}
              </View>
            );
          })}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  emptyText: { fontSize: Typography.lg, fontWeight: '600' },
  emptySubtext: { fontSize: Typography.sm },
  header: { padding: Spacing.xl, paddingBottom: Spacing.md },
  title: { fontSize: Typography.xxl, fontWeight: '800' },
  subtitle: { fontSize: Typography.sm, marginTop: 2 },
  scroll: { padding: Spacing.lg, gap: Spacing.md },

  monthCard: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden' },
  monthHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.lg },
  monthLabel: { fontSize: Typography.md, fontWeight: '700' },
  monthMeta: { fontSize: Typography.sm, marginTop: 2 },
  avgScoreBadge: { alignItems: 'center', minWidth: 54 },
  avgScoreText: { fontSize: Typography.xl, fontWeight: '900', minWidth: 54, textAlign: 'center' },
  avgScoreLabel: { fontSize: 10 },

  chartSection: { paddingHorizontal: Spacing.lg },
  sectionLabel: { fontSize: Typography.xs, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1 },

  summaryRow: {
    flexDirection: 'row', marginHorizontal: Spacing.lg,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md,
  },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryDivider: { width: 1 },
  summaryValue: { fontSize: Typography.xl, fontWeight: '800', minWidth: 48, textAlign: 'center' },
  summaryLabel: { fontSize: 10, marginTop: 2, textAlign: 'center' },

  tripRow: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderTopWidth: 1 },
  tripDate: { fontSize: Typography.sm, fontWeight: '600' },
  tripMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  tripMetaText: { fontSize: Typography.xs },
  tripMetaDot: { fontSize: Typography.xs },
  scoreBarRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm },
  tripScore: { fontSize: Typography.sm, fontWeight: '800', minWidth: 46, textAlign: 'right', flexShrink: 0 },
});
