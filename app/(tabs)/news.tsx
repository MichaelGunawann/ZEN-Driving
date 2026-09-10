import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { useStore } from '../../hooks/useStore';
import { DEMO_CRASH_NEWS } from '../../services/demoData';
import {
  LEGACY_NEWS_CACHE_KEY,
  NEWS_CACHE_KEY,
  NEWS_SEEN_KEY,
  prioritizeNewsItems,
  showNewsItemNotification,
} from '../../services/newsNotifications';
import { Radius, Shadow, Spacing, Typography } from '../../constants/theme';

type CrashNewsItem = {
  id: string;
  title: string;
  summary?: string;
  source?: string;
  link?: string;
  sourceDomain?: string;
  publishedAt?: string;
  imageUrl?: string;
  category?: 'crash' | 'vehicle';
};

type CrashStats = {
  crashes: number;
  deaths: number;
  injuries: number;
};

const PUSIKNAS_LAKA_URL = 'https://api-pusiknas.polri.go.id/laka_lantas';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const BPS_2024_CRASH_STATS: CrashStats = {
  crashes: 150906,
  deaths: 26839,
  injuries: 200596,
};
const NEWS_SOURCES = [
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
    .replace(/\s+/g, ' ')
    .trim();
}

function relativeTime(value: string | undefined, language: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(1, Math.round((Date.now() - date.getTime()) / 60000));
  if (minutes < 60) return language === 'id' ? `${minutes} menit lalu` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return language === 'id' ? `${hours} jam lalu` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  return language === 'id' ? `${days} hari lalu` : `${days}d ago`;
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
};

function parseNearbyCount(text: string, keywords: string[], defaultWhenFound = 0) {
  const lower = text.toLowerCase();
  const words = Object.keys(numberWords).join('|');
  for (const keyword of keywords) {
    const before = lower.match(new RegExp(`(\\d+|${words})\\s+(?:orang\\s+|korban\\s+)?(?:\\w+\\s+){0,2}${keyword}`, 'i'));
    const after = lower.match(new RegExp(`${keyword}(?:\\s+\\w+){0,3}\\s+(\\d+|${words})`, 'i'));
    const value = before?.[1] ?? after?.[1];
    if (value) {
      const count = numberWords[value] ?? Number(value);
      return Number.isFinite(count) ? count : 0;
    }
    if (lower.includes(keyword)) return defaultWhenFound;
  }
  return 0;
}

function deriveStatsFromNews(items: CrashNewsItem[]): CrashStats {
  return items.reduce<CrashStats>((acc, item) => {
    const text = `${item.title} ${item.summary ?? ''}`;
    return {
      crashes: acc.crashes + 1,
      deaths: acc.deaths + parseNearbyCount(text, ['tewas', 'meninggal', 'md', 'maut'], 1),
      injuries: acc.injuries + parseNearbyCount(text, ['luka-luka', 'luka berat', 'luka ringan', 'luka'], 1),
    };
  }, { crashes: 0, deaths: 0, injuries: 0 });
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

function isStrictTollCrashNews(item: CrashNewsItem) {
  const text = `${item.title} ${item.summary ?? ''}`.toLowerCase();
  const isToll = /\b(tol|jalan tol|ruas tol|gerbang tol|rest area)\b/.test(text);
  const isCrash = /(kecelakaan|tabrak|tabrakan|ditabrak|menabrak|tewas|meninggal|luka|maut)/.test(text);
  const published = item.publishedAt ? new Date(item.publishedAt).getTime() : Date.now();
  const isRecent = Number.isFinite(published) && Date.now() - published <= THIRTY_DAYS_MS;
  return isToll && isCrash && isRecent;
}

function isVehicleCareNews(item: CrashNewsItem) {
  const text = `${item.title} ${item.summary ?? ''}`.toLowerCase();
  const isVehicle =
    /(mobil|kendaraan|ban|oli|servis|service|rem|aki|baterai|mesin|filter|spooring|balancing)/.test(text);
  const isCare =
    /(ganti oli|servis|service|perawatan|tekanan ban|ban|rem|aki|baterai|filter udara|mesin|spooring|balancing|kapan|tips|biaya)/.test(text);
  const isNotSalesNoise =
    !/(meluncur|pabrik baru|penjualan|peminat|varian|harga|diskon|promo)/.test(text);
  const published = item.publishedAt ? new Date(item.publishedAt).getTime() : Date.now();
  const isRecent = Number.isFinite(published) && Date.now() - published <= THIRTY_DAYS_MS;
  return isVehicle && isCare && isNotSalesNoise && isRecent;
}

function dedupeCrashNews(items: CrashNewsItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.title.toLowerCase().replace(/[^a-z0-9\s]/gi, '').replace(/\s+/g, ' ').slice(0, 96);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeArticleImage(value: string | undefined, articleUrl?: string) {
  if (!value) return undefined;
  try {
    const decoded = decodeNewsText(value);
    if (!decoded) return undefined;
    const url = decoded.startsWith('//') ? `https:${decoded}` : new URL(decoded, articleUrl).toString();
    const lower = url.toLowerCase();
    const isPlaceholder =
      lower.includes('gstatic.com') ||
      lower.includes('google.com') ||
      lower.includes('googleusercontent.com') ||
      lower.includes('ggpht.com') ||
      lower.includes('favicon') ||
      lower.includes('placeholder') ||
      lower.includes('logo');
    return isPlaceholder ? undefined : url;
  } catch {
    return undefined;
  }
}

async function fetchArticleImage(url: string | undefined) {
  if (!url) return undefined;
  try {
    const html = await Promise.race([
      fetch(url).then((response) => response.text()),
      new Promise<string>((resolve) => setTimeout(() => resolve(''), 5000)),
    ]);
    const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ??
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
    return normalizeArticleImage(og, url);
  } catch {
    return undefined;
  }
}

function isGoogleNewsLink(url: string | undefined) {
  return !!url && /https?:\/\/news\.google\.com\/(?:rss\/)?articles\//i.test(url);
}

async function resolveGoogleNewsLink(url: string | undefined) {
  if (!url || !isGoogleNewsLink(url)) return url;
  const articleId = url.match(/\/articles\/([^?]+)/)?.[1];
  if (!articleId) return url;
  try {
    const html = await Promise.race([
      fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } as any }).then((response) => response.text()),
      new Promise<string>((resolve) => setTimeout(() => resolve(''), 6000)),
    ]);
    const signature = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
    const timestamp = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
    if (!signature || !timestamp) return url;

    const requestPayload = [
      'garturlreq',
      [
        [
          'en-US',
          'US',
          ['FINANCE_TOP_INDICES', 'WEB_TEST_1_0_0'],
          null,
          null,
          1,
          1,
          'US:en',
          null,
          180,
          null,
          null,
          null,
          null,
          null,
          0,
          null,
          null,
          [1608992183, 723341000],
        ],
        'en-US',
        'US',
        1,
        [2, 3, 4, 8],
        1,
        0,
        '655000234',
        0,
        0,
        null,
        0,
      ],
      articleId,
      Number(timestamp),
      signature,
    ];
    const batchedPayload = [[['Fbv4je', JSON.stringify(requestPayload), null, 'generic']]];
    const responseText = await Promise.race([
      fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `f.req=${encodeURIComponent(JSON.stringify(batchedPayload))}`,
      }).then((response) => response.text()),
      new Promise<string>((resolve) => setTimeout(() => resolve(''), 6000)),
    ]);
    const urls = [...responseText.matchAll(/https?:\/\/[^"\\]+/g)]
      .map((match) => match[0].replace(/\\u003d/g, '=').replace(/\\u0026/g, '&'));
    return urls.find((item) => !/google\./i.test(item)) ?? url;
  } catch {
    return url;
  }
}

async function fetchPusiknasStats() {
  try {
    const text = await (await fetch(PUSIKNAS_LAKA_URL)).text();
    const crashes = readMetricFromText(text, ['kecelakaan', 'laka', 'kejadian']);
    const deaths = readMetricFromText(text, ['meninggal', 'tewas', 'md', 'fatal']);
    const injuries = readMetricFromText(text, ['luka', 'cedera']);
    if (crashes <= 0 && deaths <= 0 && injuries <= 0) return null;
    return { crashes, deaths, injuries };
  } catch {
    return null;
  }
}

async function fetchCrashNews() {
  const sourceQuery = NEWS_SOURCES.map((item) => `site:${item.domain}`).join(' OR ');
  const query = encodeURIComponent(`(kecelakaan OR tabrak OR tabrakan OR tewas OR meninggal OR luka OR maut) (tol OR "jalan tol" OR "ruas tol") Indonesia when:30d (${sourceQuery})`);
  const url = `https://news.google.com/rss/search?q=${query}&hl=id-ID&gl=ID&ceid=ID:id`;
  const xml = await (await fetch(url)).text();
  const rawItems = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map((match, index) => {
      const body = match[1];
      const title = decodeNewsText(body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
      const summary = decodeNewsText(body.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? '');
      const source = decodeNewsText(body.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? '');
      const link = decodeNewsText(body.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
      const pubDate = decodeNewsText(body.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '');
      const rssImage = decodeNewsText(
        body.match(/<media:content[^>]+url=["']([^"']+)["']/i)?.[1] ??
        body.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1] ??
        '',
      );
      const trusted = NEWS_SOURCES.find((item) =>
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
        imageUrl: normalizeArticleImage(rssImage, link),
        category: 'crash' as const,
      };
    })
    .filter((item) => item.title.length > 0 && item.sourceDomain && isStrictTollCrashNews(item));

  const items = dedupeCrashNews(rawItems)
    .sort((a, b) => new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime())
    .slice(0, 8);
  const withImages = await Promise.all(items.map(async (item, index) => {
    const publisherLink = await resolveGoogleNewsLink(item.link);
    return {
      ...item,
      link: publisherLink,
      imageUrl: item.imageUrl ?? (index < 6 ? await fetchArticleImage(publisherLink) : undefined),
    };
  }));
  return withImages;
}

async function fetchVehicleCareNews() {
  const sourceQuery = NEWS_SOURCES.map((item) => `site:${item.domain}`).join(' OR ');
  const query = encodeURIComponent(`("ganti oli" OR "servis mobil" OR "perawatan mobil" OR "tekanan ban" OR "rem mobil" OR "aki mobil" OR "filter udara" OR "spooring" OR "balancing") (mobil OR kendaraan) Indonesia when:30d (${sourceQuery})`);
  const url = `https://news.google.com/rss/search?q=${query}&hl=id-ID&gl=ID&ceid=ID:id`;
  const xml = await (await fetch(url)).text();
  const rawItems = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map((match, index) => {
      const body = match[1];
      const title = decodeNewsText(body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
      const summary = decodeNewsText(body.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? '');
      const source = decodeNewsText(body.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? '');
      const link = decodeNewsText(body.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
      const pubDate = decodeNewsText(body.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '');
      const rssImage = decodeNewsText(
        body.match(/<media:content[^>]+url=["']([^"']+)["']/i)?.[1] ??
        body.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1] ??
        '',
      );
      const trusted = NEWS_SOURCES.find((item) =>
        source.toLowerCase().includes(item.source.toLowerCase()) ||
        link.toLowerCase().includes(item.domain),
      );
      const date = pubDate ? new Date(pubDate) : null;
      return {
        id: `vehicle-${index}-${title}`,
        title,
        summary,
        source,
        link,
        sourceDomain: trusted?.domain,
        publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined,
        imageUrl: normalizeArticleImage(rssImage, link),
        category: 'vehicle' as const,
      };
    })
    .filter((item) => item.title.length > 0 && item.sourceDomain && isVehicleCareNews(item));

  const items = dedupeCrashNews(rawItems)
    .sort((a, b) => new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime())
    .slice(0, 6);
  return Promise.all(items.map(async (item, index) => {
    const publisherLink = await resolveGoogleNewsLink(item.link);
    return {
      ...item,
      link: publisherLink,
      imageUrl: item.imageUrl ?? (index < 4 ? await fetchArticleImage(publisherLink) : undefined),
    };
  }));
}

async function fetchMixedNews() {
  const [crashNews, vehicleNews] = await Promise.all([
    fetchCrashNews().catch(() => []),
    fetchVehicleCareNews().catch(() => []),
  ]);
  return prioritizeNewsItems(dedupeCrashNews([...crashNews, ...vehicleNews]), 14);
}

export default function NewsScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const user = useStore((s) => s.user);
  const language = i18n.language === 'id' ? 'id' : 'en';
  const [items, setItems] = useState<CrashNewsItem[]>([]);
  const [stats, setStats] = useState<CrashStats>(BPS_2024_CRASH_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const notifyNewNewsItems = useCallback(async (news: CrashNewsItem[]) => {
    const links = news.map((item) => item.link).filter(Boolean) as string[];
    if (links.length === 0) return;
    const seenRaw = await AsyncStorage.getItem(NEWS_SEEN_KEY).catch(() => null);
    let seenValues: string[] = [];
    try {
      seenValues = seenRaw ? JSON.parse(seenRaw) : [];
    } catch {
      seenValues = [];
    }
    const seen = new Set<string>(seenValues);
    const fresh = news.filter((item) => item.link && !seen.has(item.link));
    await AsyncStorage.setItem(NEWS_SEEN_KEY, JSON.stringify(Array.from(new Set([...links, ...seen])).slice(0, 120))).catch(() => {});
    if (fresh.length === 0) return;
    const first = fresh[0];
    showNewsItemNotification(language, first).catch(() => {});
  }, [language]);

  const load = useCallback(async (force = false) => {
    if (!force) setLoading(true);
    if (force) setRefreshing(true);
    let usedCachedNews = false;
    try {
      if (!force) {
        const cached = await AsyncStorage.getItem(NEWS_CACHE_KEY).catch(() => null);
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            const cachedItems = prioritizeNewsItems((parsed.items ?? []) as CrashNewsItem[]);
            if (cachedItems.length > 0) {
              setItems(cachedItems);
              setStats(parsed.stats ?? BPS_2024_CRASH_STATS);
              setLoading(false);
              usedCachedNews = true;
            }
          } catch {
            AsyncStorage.removeItem(NEWS_CACHE_KEY).catch(() => {});
          }
        }
        AsyncStorage.removeItem(LEGACY_NEWS_CACHE_KEY).catch(() => {});
      }
      const news = await fetchMixedNews();
      const nextStats = BPS_2024_CRASH_STATS;
      if (news.length > 0) {
        setItems(news);
        setStats(nextStats);
        await notifyNewNewsItems(news);
        await AsyncStorage.setItem(NEWS_CACHE_KEY, JSON.stringify({
          fetchedAt: Date.now(),
          items: news,
          stats: nextStats,
        })).catch(() => {});
      } else if (!usedCachedNews) {
        setItems(prioritizeNewsItems((user?.demoCrashNews as CrashNewsItem[] | undefined) ?? DEMO_CRASH_NEWS));
        setStats(nextStats);
      }
    } catch {
      if (!usedCachedNews) {
        setItems(prioritizeNewsItems((user?.demoCrashNews as CrashNewsItem[] | undefined) ?? DEMO_CRASH_NEWS));
        setStats(BPS_2024_CRASH_STATS);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [notifyNewNewsItems, user?.demoCrashNews]);

  const openNewsItem = useCallback(async (item: CrashNewsItem) => {
    const target = await resolveGoogleNewsLink(item.link);
    if (!target) return;
    try {
      await Linking.openURL(target);
    } catch {}
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{t('newsSource')}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{t('last30Days')}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Metric icon="car-sport" label={t('crashCount')} value={stats.crashes} color={colors.danger} />
          <Metric icon="skull-outline" label={t('deathCount')} value={stats.deaths} color={colors.danger} />
          <Metric icon="medkit-outline" label={t('injuryCount')} value={stats.injuries} color={colors.warning} />
        </View>
        <View style={[styles.sourceCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
          <Ionicons name="information-circle-outline" size={17} color={colors.textMuted} />
          <Text style={[styles.sourceText, { color: colors.textMuted }]}>
            {language === 'id'
              ? 'Data resmi nasional BPS/Polri 2024. Luka = luka berat + luka ringan. Berita di bawah tetap dari 30 hari terakhir.'
              : 'Official national BPS/Polri 2024 data. Injuries = serious + minor injuries. News below still uses the last 30 days.'}
          </Text>
        </View>

        <View style={styles.sectionTop}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>{t('latestNews')}</Text>
          {loading && <ActivityIndicator size="small" color={colors.primary} />}
        </View>

        {items.length === 0 && !loading ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="newspaper-outline" size={24} color={colors.textMuted} />
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('noDataYet')}</Text>
          </View>
        ) : (
          <View style={styles.newsList}>
            {items.map((item) => {
              const hasImage = !!item.imageUrl;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.newsCard,
                    !hasImage && styles.newsCardTextOnly,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                  onPress={() => openNewsItem(item)}
                  activeOpacity={0.86}
                >
                  {hasImage && <Image source={{ uri: item.imageUrl }} style={styles.newsImage} />}
                  <View style={styles.newsBody}>
                    <Text style={[styles.newsTitle, { color: colors.textPrimary }]} numberOfLines={3}>{item.title}</Text>
                    <Text style={[styles.newsMeta, { color: colors.textMuted }]} numberOfLines={1}>
                      {[
                        item.source,
                        item.category === 'vehicle' ? (language === 'id' ? 'Perawatan kendaraan' : 'Vehicle care') : null,
                        relativeTime(item.publishedAt, language),
                      ].filter(Boolean).join(' | ')}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Metric({ icon, label, value, color }: { icon: any; label: string; value: number; color: string }) {
  return (
    <View style={styles.metric}>
      <View style={[styles.metricIcon, { backgroundColor: `${color}18` }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  title: { fontSize: 28, fontWeight: '900', letterSpacing: 0 },
  subtitle: { fontSize: Typography.sm, fontWeight: '700', marginTop: 2 },
  scroll: { padding: Spacing.xl, paddingTop: Spacing.md, paddingBottom: 110, gap: Spacing.lg },
  statsCard: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    ...Shadow.card,
  },
  sourceCard: {
    marginTop: -Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  sourceText: { flex: 1, fontSize: 11, lineHeight: 16, fontWeight: '800' },
  metric: { flex: 1, alignItems: 'center', gap: 5 },
  metricIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  metricValue: { fontSize: 25, fontWeight: '900', lineHeight: 30 },
  metricLabel: { fontSize: 10, color: '#6B7280', fontWeight: '800', textAlign: 'center' },
  sectionTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: Typography.lg, fontWeight: '900' },
  newsList: { gap: Spacing.md },
  newsCard: {
    minHeight: 116,
    borderWidth: 1,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    flexDirection: 'row',
    ...Shadow.card,
  },
  newsCardTextOnly: {
    minHeight: 102,
  },
  newsImage: { width: 112, minHeight: 116, backgroundColor: '#E5E7EB' },
  newsBody: { flex: 1, padding: Spacing.md, gap: 8, justifyContent: 'center' },
  newsTitle: { fontSize: Typography.md, fontWeight: '900', lineHeight: 20 },
  newsMeta: { fontSize: Typography.xs, fontWeight: '800' },
  emptyCard: {
    minHeight: 160,
    borderWidth: 1,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  emptyText: { fontSize: Typography.sm, fontWeight: '800' },
});
