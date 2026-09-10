// app/(tabs)/home.tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmergencyContact, PreDriveCheck, useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import { getWeather, WeatherData } from '../../services/weather';
import { getDueMaintenanceItems, maintenanceLabelKey } from '../../services/vehicleMaintenance';
import {
  getEmergencyLocationSnapshot,
  getPriorityEmergencyContact,
  openEmergencyWhatsApp,
  withEmergencyServices,
} from '../../services/emergency';
import i18n from '../../constants/i18n';
import { Spacing, Radius, Shadow, Typography } from '../../constants/theme';

type CrashNewsItem = {
  id: string;
  title: string;
  summary?: string;
  source?: string;
  link?: string;
  sourceDomain?: string;
  publishedAt?: string;
};

type CrashStats = {
  crashes: number;
  deaths: number;
  injuries: number;
  source: 'pusiknas' | 'news';
};

type CrashNewsCache = {
  language: string;
  fetchedAt: number;
  items: CrashNewsItem[];
  stats?: CrashStats;
};

const BINA_MARGA_CCTV_URL = 'https://binamarga.pu.go.id/contents/cctv_tol';
const PUSIKNAS_LAKA_URL = 'https://api-pusiknas.polri.go.id/laka_lantas';
const CRASH_NEWS_CACHE_KEY = 'zen_highway_crash_news_v2';
const CRASH_NEWS_REFRESH_MS = 12 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const TRUSTED_NEWS_SOURCES = [
  { source: 'detikcom', domain: 'detik.com' },
  { source: 'Kompas.com', domain: 'kompas.com' },
  { source: 'ANTARA News', domain: 'antaranews.com' },
  { source: 'Tempo.co', domain: 'tempo.co' },
  { source: 'CNN Indonesia', domain: 'cnnindonesia.com' },
  { source: 'Bisnis.com', domain: 'bisnis.com' },
];

function decodeNewsText(value: string) {
  return value
    .replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function fallbackCrashNews(t: (key: string) => string): CrashNewsItem[] {
  return [
    { id: 'fallback-1', title: t('highwayCrashNewsFallback1'), source: 'ZEN Driving' },
    { id: 'fallback-2', title: t('highwayCrashNewsFallback2'), source: 'ZEN Driving' },
    { id: 'fallback-3', title: t('highwayCrashNewsFallback3'), source: 'ZEN Driving' },
  ];
}

function weatherEmoji(weather: WeatherData) {
  const text = `${weather.description} ${weather.icon}`.toLowerCase();
  if (text.includes('thunder') || text.includes('petir')) return '⛈️';
  if (text.includes('rain') || text.includes('hujan') || text.includes('drizzle')) return '🌧️';
  if (text.includes('fog') || text.includes('mist') || text.includes('kabut')) return '🌫️';
  if (text.includes('cloud') || text.includes('awan') || text.includes('overcast')) return '⛅';
  return '☀️';
}

function platformWeatherEmoji(weather: WeatherData) {
  const text = `${weather.description} ${weather.icon}`.toLowerCase();
  if (text.includes('thunder') || text.includes('petir')) return '⛈️';
  if (text.includes('rain') || text.includes('hujan') || text.includes('drizzle')) return '🌧️';
  if (text.includes('fog') || text.includes('mist') || text.includes('kabut')) return '🌫️';
  if (text.includes('cloud') || text.includes('awan') || text.includes('overcast')) return '⛅';
  return '☀️';
}

function nativeWeatherEmoji(weather: WeatherData) {
  const text = `${weather.description} ${weather.icon}`.toLowerCase();
  if (text.includes('thunder') || text.includes('petir')) return '\u26c8\ufe0f';
  if (text.includes('rain') || text.includes('hujan') || text.includes('drizzle')) return '\ud83c\udf27\ufe0f';
  if (text.includes('fog') || text.includes('mist') || text.includes('kabut')) return '\ud83c\udf2b\ufe0f';
  if (text.includes('cloud') || text.includes('awan') || text.includes('overcast')) return '\u26c5';
  return '\u2600\ufe0f';
}

function formatRelativeTime(value: string | undefined, language: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(1, Math.round((Date.now() - date.getTime()) / 60000));
  const isId = language === 'id';
  if (minutes < 60) return isId ? `${minutes} menit lalu` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return isId ? `${hours} jam lalu` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  return isId ? `${days} hari lalu` : `${days}d ago`;
}

function formatUpdatedAt(value: number | null, language: string) {
  if (!value) return language === 'id' ? 'Belum diperbarui' : 'Not updated yet';
  const date = new Date(value);
  return `${language === 'id' ? 'Diperbarui' : 'Updated'} ${date.toLocaleTimeString(
    language === 'id' ? 'id-ID' : 'en-US',
    { hour: '2-digit', minute: '2-digit' },
  )}`;
}

const numberWords: Record<string, number> = {
  satu: 1,
  seorang: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
  belasan: 12,
  puluhan: 20,
};

function parseNearbyCount(text: string, keywords: string[], defaultWhenFound = 0) {
  const lower = text.toLowerCase();
  const toCount = (value: string) => {
    const count = numberWords[value] ?? Number(value);
    return Number.isFinite(count) ? count : 0;
  };
  for (const keyword of keywords) {
    const patternBefore = new RegExp(`(\\d+|${Object.keys(numberWords).join('|')})\\s+(?:orang\\s+|korban\\s+)?(?:\\w+\\s+){0,2}${keyword}`, 'i');
    const before = lower.match(patternBefore);
    if (before?.[1]) return toCount(before[1]);

    const patternAfter = new RegExp(`${keyword}(?:\\s+\\w+){0,3}\\s+(\\d+|${Object.keys(numberWords).join('|')})`, 'i');
    const after = lower.match(patternAfter);
    if (after?.[1]) return toCount(after[1]);

    if (lower.includes(keyword)) return defaultWhenFound;
  }
  return 0;
}

function isStrictTollCrashNews(item: CrashNewsItem) {
  const text = `${item.title} ${item.summary ?? ''}`.toLowerCase();
  const isToll = /\b(tol|jalan tol|ruas tol|gerbang tol|rest area)\b/.test(text);
  const isCrash = /(kecelakaan|tabrak|tabrakan|ditabrak|menabrak|tewas|meninggal|luka|maut)/.test(text);
  const published = item.publishedAt ? new Date(item.publishedAt).getTime() : Date.now();
  const isRecent = Number.isFinite(published) && Date.now() - published <= THIRTY_DAYS_MS;
  return isToll && isCrash && isRecent;
}

function dedupeCrashNews(items: CrashNewsItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.title
      .toLowerCase()
      .replace(/\s+-\s+[^-]+$/g, '')
      .replace(/[^a-z0-9\s]/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function deriveStatsFromNews(items: CrashNewsItem[]): CrashStats {
  const realItems = items.filter((item) => !item.id.startsWith('fallback'));
  return realItems.reduce<CrashStats>((acc, item) => {
    const text = `${item.title} ${item.summary ?? ''}`;
    return {
      crashes: acc.crashes + 1,
      deaths: acc.deaths + parseNearbyCount(text, ['tewas', 'meninggal', 'md', 'maut'], 1),
      injuries: acc.injuries + parseNearbyCount(text, ['luka-luka', 'luka berat', 'luka ringan', 'luka'], 1),
      source: 'news',
    };
  }, { crashes: 0, deaths: 0, injuries: 0, source: 'news' });
}

function readMetricFromUnknown(data: unknown, patterns: RegExp[]) {
  const values: number[] = [];
  const visit = (value: unknown, key = '') => {
    if (value == null) return;
    if (typeof value === 'number' && patterns.some((pattern) => pattern.test(key))) {
      values.push(value);
      return;
    }
    if (typeof value === 'string') {
      const normalized = value.replace(/[.,](?=\d{3}\b)/g, '');
      const asNumber = Number(normalized);
      if (Number.isFinite(asNumber) && patterns.some((pattern) => pattern.test(key))) {
        values.push(asNumber);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, key));
      return;
    }
    if (typeof value === 'object') {
      Object.entries(value as Record<string, unknown>).forEach(([nextKey, nextValue]) => {
        visit(nextValue, `${key} ${nextKey}`.toLowerCase());
      });
    }
  };
  visit(data);
  return Math.max(0, ...values);
}

function readMetricFromText(text: string, labels: string[]) {
  const normalized = decodeNewsText(text).replace(/\s+/g, ' ').toLowerCase();
  const labelPattern = labels.join('|');
  const after = normalized.match(new RegExp(`(?:${labelPattern})[^0-9]{0,90}([0-9][0-9.,]*)`, 'i'));
  const before = normalized.match(new RegExp(`([0-9][0-9.,]*)[^a-z0-9]{0,40}(?:${labelPattern})`, 'i'));
  const value = after?.[1] ?? before?.[1];
  if (!value) return 0;
  const count = Number(value.replace(/[.,](?=\d{3}\b)/g, ''));
  return Number.isFinite(count) ? count : 0;
}

async function fetchPusiknasCrashStats(): Promise<CrashStats | null> {
  const response = await fetch(PUSIKNAS_LAKA_URL);
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {}

  const source = parsed ?? {};
  const crashes = Math.max(
    readMetricFromUnknown(source, [/kecelakaan|laka|kejadian|total/]),
    readMetricFromText(text, ['kecelakaan', 'laka', 'kejadian']),
  );
  const deaths = Math.max(
    readMetricFromUnknown(source, [/meninggal|mati|tewas|\bmd\b|fatal/]),
    readMetricFromText(text, ['meninggal', 'tewas', 'md', 'fatal']),
  );
  const injuries = Math.max(
    readMetricFromUnknown(source, [/luka|cedera/]),
    readMetricFromText(text, ['luka', 'cedera']),
  );

  if (crashes <= 0 && deaths <= 0 && injuries <= 0) return null;
  return { crashes, deaths, injuries, source: 'pusiknas' };
}

async function fetchCrashNews(language: string, t: (key: string) => string): Promise<{ items: CrashNewsItem[]; stats: CrashStats }> {
  const sourceQuery = TRUSTED_NEWS_SOURCES
    .map((item) => `site:${item.domain}`)
    .join(' OR ');
  const query = encodeURIComponent(`(kecelakaan OR tabrak OR tabrakan OR tewas OR meninggal OR luka OR maut) (tol OR "jalan tol" OR "ruas tol") Indonesia when:30d (${sourceQuery})`);
  const url = `https://news.google.com/rss/search?q=${query}&hl=id-ID&gl=ID&ceid=ID:id`;
  const response = await fetch(url);
  const xml = await response.text();
  const rawItems = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map((match, index) => {
      const body = match[1];
      const title = decodeNewsText(body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
      const summary = decodeNewsText(body.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? '');
      const source = decodeNewsText(body.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? '');
      const link = decodeNewsText(body.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
      const pubDate = decodeNewsText(body.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '');
      const trusted = TRUSTED_NEWS_SOURCES.find((item) =>
        source.toLowerCase().includes(item.source.toLowerCase()) ||
        link.toLowerCase().includes(item.domain),
      );
      const date = pubDate ? new Date(pubDate) : null;
      return {
        id: `${index}-${title}`,
        title,
        summary,
        source,
        link,
        sourceDomain: trusted?.domain,
        publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined,
      };
    })
    .filter((item) => item.title.length > 0 && item.sourceDomain && isStrictTollCrashNews(item))
    .sort((a, b) => new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime())
    .slice(0, 12);

  const items = dedupeCrashNews(rawItems).slice(0, 6);
  const visibleItems = items.length > 0 ? items : fallbackCrashNews(t);
  const stats = deriveStatsFromNews(items);

  return { items: visibleItems, stats };
}

function ReadinessModal({
  visible, onConfirm, onCancel,
}: {
  visible: boolean;
  onConfirm: (check: PreDriveCheck) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const isId = i18n.language === 'id';
  const [kssScore, setKssScore] = useState<number | null>(null);
  const [tired, setTired] = useState<boolean | null>(null);
  const [emotional, setEmotional] = useState<boolean | null>(null);
  const [noPhone, setNoPhone] = useState<boolean | null>(null);
  const allAnswered = kssScore !== null && tired !== null && emotional !== null && noPhone !== null;
  const kssOptions = isId
    ? [
        'Sangat segar', 'Segar', 'Waspada', 'Agak lelah', 'Mulai mengantuk',
        'Sulit fokus', 'Mengantuk', 'Sangat mengantuk', 'Hampir tertidur',
      ]
    : [
        'Very alert', 'Alert', 'Awake', 'A little tired', 'Getting sleepy',
        'Hard to focus', 'Sleepy', 'Very sleepy', 'Nearly asleep',
      ];

  const Choice = ({
    label, selected, onPress, tone,
  }: { label: string; selected: boolean; onPress: () => void; tone?: string }) => (
    <TouchableOpacity
      style={[
        styles.choiceBtn,
        {
          borderColor: selected ? (tone ?? colors.primary) : colors.border,
          backgroundColor: selected ? (tone ?? colors.primary) : colors.surface,
        },
      ]}
      onPress={onPress}
    >
      <Text style={[styles.choiceText, { color: selected ? colors.textOnPrimary : colors.textPrimary }]}>{label}</Text>
    </TouchableOpacity>
  );

  const YesNo = ({
    value, onChange, yesTone = colors.danger, noTone = colors.primary,
  }: {
    value: boolean | null;
    onChange: (next: boolean) => void;
    yesTone?: string;
    noTone?: string;
  }) => (
    <View style={styles.yesNoRow}>
      <Choice label={t('yes')} selected={value === true} onPress={() => onChange(true)} tone={yesTone} />
      <Choice label={t('no')} selected={value === false} onPress={() => onChange(false)} tone={noTone} />
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.modalOverlay}>
        <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated }]}>
          <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{t('readyToGo')}</Text>
          <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
            {isId
              ? 'Isi dengan jujur, ya. Kondisi tubuh Anda saat ini menentukan keselamatan Anda di kilometer depan.'
              : 'Answer honestly. Your current condition affects your safety in the kilometers ahead.'}
          </Text>
          <ScrollView style={styles.readinessScroll} showsVerticalScrollIndicator={false}>
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Text style={[styles.questionLabel, { color: colors.textPrimary }]}>
              {isId ? 'Seberapa mengantuk Anda sekarang?' : 'How sleepy are you right now?'}
            </Text>
            <View style={styles.kssGrid}>
              {kssOptions.map((label, index) => {
                const value = index + 1;
                const selected = kssScore === value;
                const tone = value >= 7 ? colors.danger : value >= 5 ? colors.warning : colors.primary;
                return (
                  <TouchableOpacity
                    key={value}
                    style={[
                      styles.kssBtn,
                      {
                        borderColor: selected ? tone : colors.border,
                        backgroundColor: selected ? tone : colors.surface,
                      },
                    ]}
                    onPress={() => setKssScore(value)}
                  >
                    <Text style={[styles.kssNumber, { color: selected ? colors.textOnPrimary : colors.textPrimary }]}>{value}</Text>
                    <Text style={[styles.kssDesc, { color: selected ? colors.textOnPrimary : colors.textSecondary }]} numberOfLines={2}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.questionLabel, { color: colors.textPrimary }]}>{t('preDriveTired')}</Text>
            <YesNo value={tired} onChange={setTired} />
            <Text style={[styles.questionLabel, { color: colors.textPrimary }]}>{t('preDriveEmotional')}</Text>
            <YesNo value={emotional} onChange={setEmotional} />
            <Text style={[styles.questionLabel, { color: colors.textPrimary }]}>{t('preDrivePhoneFree')}</Text>
            <YesNo value={noPhone} onChange={setNoPhone} yesTone={colors.primary} noTone={colors.danger} />
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <TouchableOpacity
              style={[styles.modalBtn, { backgroundColor: colors.primary }, !allAnswered && styles.modalBtnDisabled]}
              onPress={() => {
                if (!allAnswered) return;
                onConfirm({
                  kssScore,
                  isTired: tired,
                  isEmotional: emotional,
                  noPhone,
                  checkedAt: Date.now(),
                });
              }}
              disabled={!allAnswered}
            >
              <Text style={[styles.modalBtnText, { color: colors.textOnPrimary }]}>{t('yesProceed')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.modalBtnOutline, { borderColor: colors.border }]} onPress={onCancel}>
              <Text style={[styles.modalBtnOutlineText, { color: colors.textSecondary }]}>{t('noCancel')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function EmergencyFAB() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const userContacts = useStore((s) => s.emergencyContacts);
  const contacts = withEmergencyServices(userContacts);
  const [open, setOpen] = useState(false);
  const lastSosTapRef = useRef(0);
  const sosTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (sosTapTimerRef.current) clearTimeout(sosTapTimerRef.current);
  }, []);

  const callContact = async (contact: EmergencyContact) => {
    const location = await getEmergencyLocationSnapshot();
    await openEmergencyWhatsApp(contact, location, i18n.language);
    setOpen(false);
  };

  const openContactList = () => {
    if (sosTapTimerRef.current) clearTimeout(sosTapTimerRef.current);
    sosTapTimerRef.current = null;
    lastSosTapRef.current = 0;
    setOpen(true);
  };

  const triggerEmergencySos = () => {
    const now = Date.now();
    if (now - lastSosTapRef.current < 360) {
      openContactList();
      return;
    }
    lastSosTapRef.current = now;
    if (sosTapTimerRef.current) clearTimeout(sosTapTimerRef.current);
    sosTapTimerRef.current = setTimeout(() => {
      const priorityContact = getPriorityEmergencyContact(userContacts);
      if (priorityContact) callContact(priorityContact);
      lastSosTapRef.current = 0;
      sosTapTimerRef.current = null;
    }, 260);
  };

  if (contacts.length === 0) return null;

  return (
    <>
      <TouchableOpacity style={[styles.fab, { backgroundColor: colors.danger }]} onPress={triggerEmergencySos} onLongPress={openContactList}>
        <View style={styles.fabIcon}>
          <Ionicons name="call" size={18} color="#fff" />
        </View>
        <Text style={styles.fabText}>SOS</Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="slide">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setOpen(false)}>
          <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated, paddingBottom: Spacing.xxl }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{t('emergencyTitle')}</Text>
            {contacts.map((c) => (
              <TouchableOpacity
                key={c.id}
                style={[styles.emergencyContactRow, { borderBottomColor: colors.border }]}
                onPress={() => callContact(c)}
              >
                <View style={[styles.emergencyAvatar, { backgroundColor: c.isSystem ? colors.warningLight : colors.dangerLight }]}>
                  <Text style={[styles.emergencyAvatarText, { color: c.isSystem ? colors.warning : colors.danger }]}>
                    {(c.name?.[0] ?? '?').toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.emergencyName, { color: colors.textPrimary }]}>{c.name}</Text>
                  <Text style={[styles.emergencyPhone, { color: colors.textSecondary }]}>{c.phone}</Text>
                </View>
                <View style={[styles.callBtn, { backgroundColor: c.channel === 'phone' ? colors.warning : colors.danger }]}>
                  <Ionicons name={c.channel === 'phone' ? 'call' : 'logo-whatsapp'} size={18} color="#fff" />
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
  const updateDrive = useStore((s) => s.updateDrive);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [showReadiness, setShowReadiness] = useState(false);
  const [crashNews, setCrashNews] = useState<CrashNewsItem[]>(() => fallbackCrashNews(t));
  const [crashStats, setCrashStats] = useState<CrashStats>(() => ({ crashes: 0, deaths: 0, injuries: 0, source: 'news' }));
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<number | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);

  const loadCrashNews = useCallback(async (force = false) => {
    let cached: CrashNewsCache | null = null;
    try {
      const raw = await AsyncStorage.getItem(CRASH_NEWS_CACHE_KEY);
      cached = raw ? JSON.parse(raw) : null;
      if (cached?.language === language && Array.isArray(cached.items) && cached.items.length > 0) {
        setCrashNews(cached.items);
        if (cached.stats) setCrashStats(cached.stats);
        setNewsUpdatedAt(cached.fetchedAt);
        if (!force && Date.now() - cached.fetchedAt < CRASH_NEWS_REFRESH_MS) return;
      }
    } catch {}

    setNewsLoading(true);
    try {
      const { items, stats: newsStats } = await fetchCrashNews(language, t);
      const stats = await fetchPusiknasCrashStats().catch(() => null) ?? newsStats;
      const fetchedAt = Date.now();
      const nextCache: CrashNewsCache = { language, fetchedAt, items, stats };
      setCrashNews(items);
      setCrashStats(stats);
      setNewsUpdatedAt(fetchedAt);
      await AsyncStorage.setItem(CRASH_NEWS_CACHE_KEY, JSON.stringify(nextCache));
    } catch {
      if (!cached?.items?.length) {
        const fallbackItems = fallbackCrashNews(t);
        setCrashNews(fallbackItems);
        setCrashStats(deriveStatsFromNews([]));
        setNewsUpdatedAt(null);
      }
    } finally {
      setNewsLoading(false);
    }
  }, [language, t]);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const loc = await Location.getCurrentPositionAsync({});
      const w = await getWeather(loc.coords.latitude, loc.coords.longitude);
      setWeather(w);
    })();
  }, []);

  useEffect(() => {
    loadCrashNews(false);
  }, [loadCrashNews]);

  const primaryVehicle = user?.vehicles?.find((vehicle) => vehicle.isPrimary) ?? user?.vehicles?.[0];
  const vehicleText = primaryVehicle
    ? `${primaryVehicle.brand}${primaryVehicle.model ? ` ${primaryVehicle.model}` : ''} ${primaryVehicle.year}`
    : t('notSet');
  const visibleNews = crashNews.slice(0, 6);
  const handleStartDrive = () => {
    const dueItems = getDueMaintenanceItems(primaryVehicle);
    if (primaryVehicle && dueItems.length > 0) {
      Alert.alert(
        t('vehicleMaintenanceDueTitle'),
        `${vehicleText}\n${dueItems.map((item) => `${t(maintenanceLabelKey(item.key))}: ${Math.abs(item.remainingKm)} km ${t('overdue')}`).join('\n')}`,
        [
          { text: t('openVehicleDashboard'), onPress: () => router.push('/safety/vehicle') },
          { text: t('continueDrive'), onPress: () => setShowReadiness(true) },
        ],
      );
      return;
    }
    setShowReadiness(true);
  };

  const menuItems: { icon: string; label: string; route?: string | null; url?: string; color: string }[] = [
    { icon: 'shield-checkmark', label: t('driverCheck'), route: '/safety/driver', color: colors.info },
    { icon: 'car-sport', label: t('vehicleCheck'), route: '/safety/vehicle', color: colors.warning },
    { icon: 'call', label: t('emergencyContacts'), route: '/emergency', color: colors.danger },
    { icon: 'videocam', label: t('trafficCctv'), route: null, url: BINA_MARGA_CCTV_URL, color: colors.textSecondary },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: colors.textPrimary }]} numberOfLines={1}>
              {`${t('greeting')}, ${user?.name ?? 'Driver'}`}
            </Text>
            <Text style={[styles.driverID, { color: colors.textMuted }]} numberOfLines={1}>
              {`ID: ${user?.driverID ?? '-'} | ${vehicleText}`}
            </Text>
            <View style={styles.weatherInline}>
              {weather ? (
                <>
                  <Text style={styles.weatherEmoji}>{nativeWeatherEmoji(weather)}</Text>
                  <Text style={[styles.weatherTemp, { color: colors.textPrimary }]} numberOfLines={1}>
                    {`${weather.temperature} C`}
                  </Text>
                  <Text style={[styles.weatherDesc, { color: colors.textMuted }]} numberOfLines={1}>
                    {weather.description}
                  </Text>
                </>
              ) : (
                <Text style={[styles.weatherDesc, { color: colors.textMuted }]}>{t('loadingWeather')}</Text>
              )}
            </View>
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity
              style={[styles.themeBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
              onPress={() => router.push('/settings')}
            >
              <Ionicons name="settings-sharp" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.drivePanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View>
            <Text style={[styles.panelLabel, { color: colors.textMuted }]}>{t('driveScore')}</Text>
            <Text style={[styles.scoreNumber, { color: colors.textPrimary }]}>{user?.totalScore ?? 0}</Text>
            <Text style={[styles.scoreTrips, { color: colors.textMuted }]}>
              {`${user?.totalTrips ?? 0} ${t('trips')}`}
            </Text>
          </View>
          <View style={[styles.scoreBadge, { backgroundColor: colors.primary + '18' }]}>
            <Ionicons name="sparkles" size={16} color={colors.primary} />
            <Text style={[styles.scoreBadgeText, { color: colors.primary }]}>
              {t('totalPoints')}
            </Text>
          </View>
        </View>

        <Text style={[styles.quickTitle, { color: colors.textPrimary }]}>{t('quickMenu')}</Text>
        <View style={styles.quickGrid}>
          {menuItems.map((item) => (
            <TouchableOpacity
              key={item.label}
              style={[styles.quickItem, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => item.url ? Linking.openURL(item.url) : item.route && router.push(item.route as any)}
            >
              <View style={[styles.quickIcon, { backgroundColor: item.color + '20' }]}>
                <Ionicons name={item.icon as any} size={20} color={item.color} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.textPrimary }]} numberOfLines={2}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={[styles.startBtn, { backgroundColor: colors.primary }, Shadow.green]}
          onPress={handleStartDrive}
        >
          <Ionicons name="play-circle" size={26} color={colors.textOnPrimary} />
          <Text style={[styles.startBtnText, { color: colors.textOnPrimary }]}>{t('startDrive')}</Text>
        </TouchableOpacity>

        <View style={styles.newsSection}>
          <View style={styles.sectionHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>{t('crashData')}</Text>
              <Text style={[styles.sectionMeta, { color: colors.textMuted }]}>
                {t('last30Days')}
              </Text>
            </View>
          </View>

          <View style={styles.crashDataRow}>
            <View style={[styles.crashDataCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.crashDataIcon, { backgroundColor: colors.dangerLight }]}>
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
              </View>
              <Text style={[styles.crashDataValue, { color: colors.textPrimary }]}>{crashStats.crashes}</Text>
              <Text style={[styles.crashDataLabel, { color: colors.textMuted }]}>{t('crashCount')}</Text>
            </View>
            <View style={[styles.crashDataCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.crashDataIcon, { backgroundColor: colors.warningLight }]}>
                <Ionicons name="pulse" size={18} color={colors.warning} />
              </View>
              <Text style={[styles.crashDataValue, { color: colors.textPrimary }]}>{crashStats.deaths}</Text>
              <Text style={[styles.crashDataLabel, { color: colors.textMuted }]}>{t('deathCount')}</Text>
            </View>
            <View style={[styles.crashDataCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.crashDataIcon, { backgroundColor: colors.info + '20' }]}>
                <Ionicons name="medkit" size={18} color={colors.info} />
              </View>
              <Text style={[styles.crashDataValue, { color: colors.textPrimary }]}>{crashStats.injuries}</Text>
              <Text style={[styles.crashDataLabel, { color: colors.textMuted }]}>{t('injuryCount')}</Text>
            </View>
          </View>

          <View style={styles.newsHeaderRow}>
            <Text style={[styles.newsTitle, { color: colors.textPrimary }]}>{t('latestNews')}</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.newsCarousel}
          >
            {visibleNews.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.newsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                onPress={() => item.link && Linking.openURL(item.link)}
                disabled={!item.link}
                activeOpacity={0.84}
              >
                <View style={styles.newsTopRow}>
                  <View style={styles.newsSourceRow}>
                    <View style={styles.newsImageBox}>
                      {item.sourceDomain ? (
                        <Image source={{ uri: `https://www.google.com/s2/favicons?domain=${item.sourceDomain}&sz=64` }} style={styles.newsImage} />
                      ) : (
                        <Ionicons name="alert-circle" size={20} color={colors.danger} />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.newsSource, { color: colors.danger }]} numberOfLines={1}>
                        {item.source || t('newsSource')}
                      </Text>
                      <Text style={[styles.newsTime, { color: colors.textMuted }]} numberOfLines={1}>
                        {formatRelativeTime(item.publishedAt, language)}
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="open-outline" size={15} color={colors.textMuted} />
                </View>
                <Text style={[styles.newsCardTitle, { color: colors.textPrimary }]} numberOfLines={3}>
                  {item.title}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </ScrollView>

      <ReadinessModal
        visible={showReadiness}
        onConfirm={(preDriveCheck) => {
          updateDrive({ preDriveCheck, isActive: true, startTime: Date.now() });
          setShowReadiness(false);
          router.push('/drive');
        }}
        onCancel={() => setShowReadiness(false)}
      />
      <EmergencyFAB />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingBottom: 128 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.lg,
    gap: Spacing.md,
  },
  greeting: { fontSize: Typography.lg, fontWeight: '800' },
  driverID: { fontSize: Typography.xs, marginTop: 3, fontWeight: '700' },
  themeBtn: {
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
  headerRight: { alignItems: 'flex-end', gap: Spacing.sm },
  drivePanel: {
    marginHorizontal: Spacing.xl,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    ...Shadow.card,
  },
  panelLabel: { fontSize: Typography.xs, fontWeight: '900', textTransform: 'uppercase' },
  scoreNumber: { fontSize: 38, fontWeight: '900', lineHeight: 42 },
  scoreTrips: { fontSize: Typography.xs, marginTop: 2, fontWeight: '700' },
  weatherInline: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: '96%',
  },
  weatherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  weatherEmoji: { fontSize: 22, lineHeight: 30, paddingTop: 1 },
  weatherTemp: { fontSize: Typography.sm, fontWeight: '900' },
  weatherDesc: { flexShrink: 1, fontSize: Typography.xs, fontWeight: '800' },
  scoreBadge: {
    minWidth: 106,
    minHeight: 34,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  scoreBadgeText: { fontSize: Typography.xs, fontWeight: '900' },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.lg,
    borderRadius: Radius.md,
    minHeight: 58,
    paddingVertical: Spacing.lg,
    gap: Spacing.sm,
  },
  startBtnText: { fontSize: Typography.md, fontWeight: '900', letterSpacing: 0 },
  quickTitle: {
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.xl,
    marginBottom: Spacing.sm,
    fontSize: Typography.lg,
    fontWeight: '900',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xl,
  },
  quickItem: {
    width: '48.5%',
    minHeight: 82,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  quickIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: { flex: 1, fontSize: Typography.sm, fontWeight: '900', lineHeight: 17 },
  newsSection: { marginTop: Spacing.xl, marginHorizontal: Spacing.xl },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md, gap: Spacing.md },
  sectionTitle: { fontSize: Typography.lg, fontWeight: '900' },
  sectionMeta: { fontSize: 10, fontWeight: '800', marginTop: 3 },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crashDataRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  crashDataCard: {
    flex: 1,
    minHeight: 92,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    justifyContent: 'space-between',
  },
  crashDataIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crashDataValue: { fontSize: 22, fontWeight: '900', lineHeight: 25 },
  crashRoadValue: { fontSize: Typography.md, fontWeight: '900', lineHeight: 22 },
  crashDataLabel: { fontSize: 10, fontWeight: '800' },
  newsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  newsTitle: { fontSize: Typography.md, fontWeight: '900' },
  newsHint: { fontSize: Typography.xs, fontWeight: '800' },
  newsCarousel: {
    gap: Spacing.sm,
    paddingRight: Spacing.xl,
  },
  newsCard: {
    width: 270,
    minHeight: 126,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  newsTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.md },
  newsSourceRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1 },
  newsImageBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239,68,68,0.12)',
  },
  newsImage: { width: 24, height: 24, borderRadius: 6 },
  newsSource: { fontSize: Typography.xs, fontWeight: '900' },
  newsTime: { fontSize: 10, fontWeight: '700', marginTop: 1 },
  newsCardTitle: { fontSize: Typography.sm, fontWeight: '900', lineHeight: 19, marginTop: Spacing.md },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    paddingBottom: Spacing.xxxl,
    maxHeight: '92%',
  },
  modalTitle: { fontSize: Typography.xl, fontWeight: '800', marginBottom: Spacing.xs },
  modalSubtitle: { fontSize: Typography.sm, marginBottom: Spacing.lg },
  readinessScroll: { maxHeight: 620 },
  divider: { height: 1, marginVertical: Spacing.md },
  questionLabel: { fontSize: Typography.sm, fontWeight: '800', marginBottom: Spacing.sm },
  kssGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  kssBtn: {
    width: '31.5%',
    minHeight: 64,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 6,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kssNumber: { fontSize: 16, fontWeight: '900', marginBottom: 2 },
  kssDesc: { fontSize: 10, fontWeight: '800', textAlign: 'center', lineHeight: 13 },
  yesNoRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  choiceBtn: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
  },
  choiceText: { fontSize: Typography.xs, fontWeight: '800', textAlign: 'center' },
  modalBtn: { borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center', marginBottom: Spacing.sm },
  modalBtnDisabled: { opacity: 0.4 },
  modalBtnText: { fontWeight: '800', fontSize: Typography.md },
  modalBtnOutline: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center' },
  modalBtnOutlineText: { fontSize: Typography.md },
  fab: {
    position: 'absolute',
    bottom: Spacing.xl,
    right: Spacing.xl,
    minWidth: 82,
    minHeight: 48,
    borderRadius: Radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 7,
    ...Shadow.card,
  },
  fabIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabText: { color: '#fff', fontSize: Typography.md, fontWeight: '900', lineHeight: 18 },
  fabSubText: { color: 'rgba(255,255,255,0.82)', fontSize: 10, fontWeight: '700' },
  emergencyContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  emergencyAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  emergencyAvatarText: { fontWeight: '700', fontSize: Typography.lg },
  emergencyName: { fontSize: Typography.md, fontWeight: '600' },
  emergencyPhone: { fontSize: Typography.sm, marginTop: 2 },
  callBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
