import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export const NEWS_CACHE_KEY = 'zen_news_tab_crash_v2';
export const LEGACY_NEWS_CACHE_KEY = 'zen_news_tab_crash_v1';
export const NEWS_SEEN_KEY = 'zen_news_seen_links_v2';

export type NewsNotificationItem = {
  title: string;
  source?: string;
  publishedAt?: string;
  imageUrl?: string;
  category?: 'crash' | 'vehicle';
};

const ZenDnd = NativeModules.ZenDnd as {
  showNewsUpdateNotification?: (language: string, title: string, detail: string) => Promise<boolean>;
} | undefined;

let notificationPermissionAsked = false;

async function ensureNotificationPermission() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33 || notificationPermissionAsked) return true;
  notificationPermissionAsked = true;
  const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => 'denied');
  return granted === PermissionsAndroid.RESULTS.GRANTED;
}

function newsTime(item: { publishedAt?: string }) {
  const time = item.publishedAt ? new Date(item.publishedAt).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

export function prioritizeNewsItems<T extends { imageUrl?: string; publishedAt?: string }>(items: T[], limit = 14) {
  const sorted = [...items].sort((a, b) => newsTime(b) - newsTime(a));
  const withImages = sorted.filter((item) => !!item.imageUrl);
  const withoutImages = sorted.filter((item) => !item.imageUrl);
  return [...withImages, ...withoutImages].slice(0, limit);
}

export function newsNotificationLabel(item: NewsNotificationItem, language: string) {
  return item.category === 'vehicle'
    ? (language === 'id' ? 'Perawatan kendaraan' : 'Vehicle care')
    : (language === 'id' ? 'Kecelakaan tol' : 'Toll crash');
}

export async function showNewsItemNotification(language: string, item: NewsNotificationItem) {
  if (Platform.OS !== 'android' || !ZenDnd?.showNewsUpdateNotification || !item.title.trim()) return false;
  if (!(await ensureNotificationPermission())) return false;
  return ZenDnd.showNewsUpdateNotification(language, item.title, newsNotificationLabel(item, language)).catch(() => false);
}

export async function showRandomCachedNewsNotification(language: string) {
  const raw = await AsyncStorage.getItem(NEWS_CACHE_KEY).catch(() => null);
  if (!raw) return false;
  let parsed: { items?: NewsNotificationItem[] } | null = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const items = prioritizeNewsItems(parsed?.items ?? []);
  if (items.length === 0) return false;
  const imageItems = items.filter((item) => !!item.imageUrl);
  const pool = imageItems.length > 0 ? imageItems : items;
  const item = pool[Math.floor(Math.random() * pool.length)];
  return showNewsItemNotification(language, item);
}

function msUntilNextNoon(now = new Date()) {
  const next = new Date(now);
  next.setHours(12, 0, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next.getTime() - now.getTime();
}

export function scheduleDailyNoonNewsNotification(language: string) {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;

  const scheduleNext = () => {
    if (cancelled) return;
    timeout = setTimeout(() => {
      showRandomCachedNewsNotification(language).finally(scheduleNext);
    }, msUntilNextNoon());
  };

  scheduleNext();
  return () => {
    cancelled = true;
    if (timeout) clearTimeout(timeout);
  };
}
