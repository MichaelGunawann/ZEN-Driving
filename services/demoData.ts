import firestore from '@react-native-firebase/firestore';
import type { UserProfile, Vehicle } from '../hooks/useStore';

export const DEMO_DATA_VERSION = '20260612-june-ranks-v1';

type DemoSession = {
  id: string;
  date: string;
  score: number;
  distance: number;
  speedingEvents: number;
  aggressiveEvents: number;
  duration: number;
  startTime: number;
  endTime: number;
};

export type DemoLeaderboardEntry = {
  uid: string;
  name: string;
  driverID: string;
  photoURL?: string;
  publicAchievementBadges?: string[];
  totalScore: number;
  totalTrips: number;
  totalDistanceKm: number;
  totalSpeedingEvents: number;
  totalAggressiveEvents: number;
  recentDriveHistory: DemoSession[];
};

export type DemoCrashNewsItem = {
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

const demoBase = new Date('2026-06-04T08:00:00+07:00').getTime();

function isoDaysAgo(days: number, hour = 8, minute = 0) {
  const date = new Date(demoBase - days * 24 * 60 * 60 * 1000);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function session(
  id: string,
  daysAgo: number,
  score: number,
  distance: number,
  durationMinutes: number,
  speedingEvents = 0,
  aggressiveEvents = 0,
): DemoSession {
  const start = new Date(isoDaysAgo(daysAgo, 7 + (daysAgo % 8), (daysAgo * 7) % 50)).getTime();
  const end = start + durationMinutes * 60 * 1000;
  return {
    id,
    date: new Date(start).toISOString(),
    score,
    distance,
    duration: durationMinutes * 60,
    startTime: start,
    endTime: end,
    speedingEvents,
    aggressiveEvents,
  };
}

function juneSession(
  id: string,
  day: number,
  score: number,
  distance: number,
  durationMinutes: number,
  speedingEvents = 0,
  aggressiveEvents = 0,
  hour = 7,
): DemoSession {
  const paddedDay = String(day).padStart(2, '0');
  const paddedHour = String(hour).padStart(2, '0');
  const minute = String((day * 7) % 50).padStart(2, '0');
  const start = new Date(`2026-06-${paddedDay}T${paddedHour}:${minute}:00+07:00`).getTime();
  const end = start + durationMinutes * 60 * 1000;
  return {
    id,
    date: new Date(start).toISOString(),
    score,
    distance,
    duration: durationMinutes * 60,
    startTime: start,
    endTime: end,
    speedingEvents,
    aggressiveEvents,
  };
}

const currentMonthClean = [
  juneSession('demo-jun-12', 12, 140, 64.4, 93),
  juneSession('demo-jun-10', 10, 130, 58.9, 87),
  juneSession('demo-jun-08', 8, 0, 72.1, 105, 1, 0),
  juneSession('demo-jun-07', 7, 150, 70.4, 100),
  juneSession('demo-jun-05', 5, 120, 64.8, 86),
  juneSession('demo-jun-04', 4, 0, 52.5, 70, 0, 1),
  juneSession('demo-jun-02', 2, 170, 78.2, 114),
  juneSession('demo-jun-01', 1, 210, 86.6, 132),
];

const previousMonth = [
  session('demo-may-01', 34, 0, 18.1, 52, 1, 0),
  session('demo-may-02', 37, 84, 14.7, 56),
  session('demo-may-03', 40, -12, 21.8, 64, 0, 1),
  session('demo-may-04', 43, 96, 17.5, 64),
  session('demo-may-05', 47, 0, 22.2, 70, 2, 0),
  session('demo-may-06', 52, 102, 19.4, 68),
  session('demo-may-07', 56, 88, 16.3, 59),
  session('demo-may-08', 60, -8, 24.8, 76, 1, 1),
];

const olderMonth = [
  session('demo-apr-01', 70, 74, 13.2, 49),
  session('demo-apr-02', 75, 81, 15.8, 54),
  session('demo-apr-03', 81, 90, 18.4, 60),
  session('demo-apr-04', 88, 65, 11.6, 43),
];

export const DEMO_OWN_SESSIONS = [...currentMonthClean, ...previousMonth, ...olderMonth];

function totals(rows: DemoSession[]) {
  return rows.reduce(
    (acc, item) => ({
      totalScore: acc.totalScore + item.score,
      totalTrips: acc.totalTrips + 1,
      totalDistanceKm: acc.totalDistanceKm + item.distance,
      totalSpeedingEvents: acc.totalSpeedingEvents + item.speedingEvents,
      totalAggressiveEvents: acc.totalAggressiveEvents + item.aggressiveEvents,
    }),
    {
      totalScore: 0,
      totalTrips: 0,
      totalDistanceKm: 0,
      totalSpeedingEvents: 0,
      totalAggressiveEvents: 0,
    },
  );
}

function friend(
  uid: string,
  name: string,
  driverID: string,
  photoName: string,
  rows: DemoSession[],
  publicAchievementBadges: string[] = ['first_drive', 'road_regular', 'consistent'],
): DemoLeaderboardEntry {
  return {
    uid,
    name,
    driverID,
    photoURL: `https://ui-avatars.com/api/?name=${encodeURIComponent(photoName)}&background=0EA5E9&color=fff&bold=true`,
    publicAchievementBadges,
    recentDriveHistory: rows,
    ...totals(rows),
  };
}

export const DEMO_FRIENDS: DemoLeaderboardEntry[] = [
  friend('demo-friend-satria', 'Satria Nugraha', 'ZEN-ZENM', 'Satria Nugraha', [
    juneSession('satria-jun-12', 12, 240, 92.4, 150),
    juneSession('satria-jun-11', 11, 230, 88.6, 143),
    juneSession('satria-jun-10', 10, 225, 84.9, 138),
    juneSession('satria-jun-09', 9, 220, 86.1, 135),
    juneSession('satria-jun-08', 8, 215, 79.3, 130),
    juneSession('satria-jun-07', 7, 210, 78.4, 128),
    juneSession('satria-jun-06', 6, 205, 76.5, 126),
    juneSession('satria-jun-05', 5, 200, 74.7, 122),
    juneSession('satria-jun-04', 4, 195, 72.8, 118),
    juneSession('satria-jun-03', 3, 190, 70.2, 116),
    juneSession('satria-jun-02', 2, 185, 68.9, 112),
    juneSession('satria-jun-01', 1, 180, 66.4, 110),
  ], ['clean_200', 'road_regular', 'consistent']),
  friend('demo-friend-alya', 'Alya Prameswari', 'ZEN-PLAT', 'Alya Prameswari', [
    juneSession('alya-jun-11', 11, 190, 75.2, 122),
    juneSession('alya-jun-10', 10, 185, 72.6, 118),
    juneSession('alya-jun-09', 9, 180, 70.7, 114),
    juneSession('alya-jun-08', 8, 170, 68.5, 110),
    juneSession('alya-jun-07', 7, 165, 64.1, 105),
    juneSession('alya-jun-06', 6, 160, 60.4, 101),
    juneSession('alya-jun-05', 5, 155, 58.3, 97),
    juneSession('alya-jun-04', 4, 150, 56.1, 94),
    juneSession('alya-jun-03', 3, 145, 54.9, 91),
    juneSession('alya-jun-02', 2, 0, 61.2, 99, 1, 0),
  ], ['clean_200', 'speed_guardian', 'road_regular']),
  friend('demo-friend-nadia', 'Nadia Lestari', 'ZEN-SILV', 'Nadia Lestari', [
    juneSession('nadia-jun-12', 12, 120, 42.5, 74),
    juneSession('nadia-jun-10', 10, 115, 40.7, 71),
    juneSession('nadia-jun-08', 8, 110, 38.2, 68),
    juneSession('nadia-jun-06', 6, 105, 36.4, 65),
    juneSession('nadia-jun-04', 4, 100, 34.8, 62),
    juneSession('nadia-jun-02', 2, 0, 29.1, 56, 0, 1),
  ], ['first_drive', 'speed_guardian', 'consistent']),
  friend('demo-friend-bima', 'Bima Santoso', 'ZEN-BRON', 'Bima Santoso', [
    juneSession('bima-jun-12', 12, 95, 31.2, 60),
    juneSession('bima-jun-08', 8, 90, 29.8, 57),
    juneSession('bima-jun-05', 5, 85, 27.4, 54),
    juneSession('bima-jun-02', 2, 0, 22.1, 48, 1, 0),
  ], ['first_drive', 'calm_driver', 'consistent']),
  friend('demo-friend-raffi', 'Raffi Mahendra', 'ZEN-ROOK', 'Raffi Mahendra', [
    juneSession('raffi-jun-10', 10, 55, 18.5, 38),
    juneSession('raffi-jun-06', 6, 40, 15.3, 32),
    juneSession('raffi-jun-02', 2, 0, 16.1, 34, 1, 1),
  ], ['first_drive', 'calm_driver', 'speed_guardian']),
];

function demoSelfEntry(user: UserProfile): DemoLeaderboardEntry {
  const name = user.name || 'Michael Gunawan';
  return {
    uid: user.uid,
    name,
    driverID: user.driverID || 'ZD-DEMO',
    photoURL: user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=16A34A&color=fff&bold=true`,
    publicAchievementBadges: ['first_drive', 'road_regular', 'consistent'],
    recentDriveHistory: DEMO_OWN_SESSIONS,
    ...totals(DEMO_OWN_SESSIONS),
  };
}

function demoLeaderboardEntriesFor(user: UserProfile) {
  return [demoSelfEntry(user), ...DEMO_FRIENDS];
}

export const DEMO_CRASH_STATS = {
  crashes: 42,
  deaths: 7,
  injuries: 63,
};

export const DEMO_CRASH_NEWS: DemoCrashNewsItem[] = [
  {
    id: 'demo-news-1',
    title: 'Tabrakan Beruntun 8 Mobil di Tol Jagorawi Arah Bogor',
    source: 'detikcom',
    sourceDomain: 'detik.com',
    link: 'https://news.detik.com/berita/d-8510721/tabrakan-beruntun-8-mobil-di-tol-jagorawi-arah-bogor',
    publishedAt: isoDaysAgo(2, 13, 1),
    summary: 'Dummy berita untuk demo thesis. Data ini bukan laporan real-time.',
    category: 'crash',
  },
  {
    id: 'demo-news-2',
    title: 'Truk Bawa Pipa Baja Kecelakaan di Jalan Tol, Muatan Berserakan-Dihantam CR-V',
    source: 'detikcom',
    sourceDomain: 'detik.com',
    link: 'https://www.detik.com/sumut/berita/d-8512417/truk-bawa-pipa-baja-kecelakaan-di-jalan-tol-muatan-berserakan-dihantam-cr-v',
    publishedAt: isoDaysAgo(3, 20, 2),
    summary: 'Dummy berita untuk demo thesis. Data ini bukan laporan real-time.',
    category: 'crash',
  },
  {
    id: 'demo-news-3',
    title: '8 Kendaraan Terlibat Kecelakaan Beruntun di Tol Jagorawi KM 19 Bogor',
    source: 'Kompas.com',
    sourceDomain: 'kompas.com',
    link: 'https://regional.kompas.com/read/2026/05/30/131005578/8-kendaraan-terlibat-kecelakaan-beruntun-di-tol-jagorawi-km-19-bogor',
    publishedAt: isoDaysAgo(4, 13, 10),
    summary: 'Dummy berita untuk demo thesis. Data ini bukan laporan real-time.',
    category: 'crash',
  },
  {
    id: 'demo-news-4',
    title: 'Fortuner Terbalik di Tol Jagorawi Arah Bogor, Pengemudi Terluka',
    source: 'detikcom',
    sourceDomain: 'detik.com',
    link: 'https://news.detik.com/berita/d-8513000/fortuner-terbalik-di-tol-jagorawi-arah-bogor-pengemudi-terluka',
    publishedAt: isoDaysAgo(5, 11, 47),
    summary: 'Dummy berita untuk demo thesis. Data ini bukan laporan real-time.',
    category: 'crash',
  },
  {
    id: 'demo-news-care-1',
    title: 'Berapa Lama Umur Baterai Mobil Listrik dan Hybrid? Ini Penjelasan Ahli',
    source: 'Kompas.com',
    sourceDomain: 'kompas.com',
    link: 'https://news.google.com/rss/articles/CBMiwAFBVV95cUxNWkhBaEJYWDRZQ21XaTlqWm1hZkVua2FjVU9SN3Z2cWxuajBNbmZxanhPNXh2bG93WVdSNC1Ockc5dHJqSzZwa0hUdEhiRnZ0aHliTUVIUzdmcjgzN0JHY1kwdkdTWWZ3aDlxQlhFQ0d4dEtBemNMMXh3ZzFhZTRWcDhfRHdyTk5DSVVERjllVlFJdFdOdUpEdE1mOWFMMmJoc3pLWk9FQk1DM3Z5QUY2YkRuVkk1VWo0TXVzVFBnYnM?oc=5',
    publishedAt: isoDaysAgo(0, 10, 22),
    summary: 'Berita perawatan kendaraan dari media berita untuk demo.',
    category: 'vehicle',
  },
  {
    id: 'demo-news-care-2',
    title: 'Perawatan Baterai Mobil EV dan Hybrid, Berapa Biayanya?',
    source: 'Kompas.com',
    sourceDomain: 'kompas.com',
    link: 'https://news.google.com/rss/articles/CBMirAFBVV95cUxOd0ljaWRIdGJXV0Z1d2liN2laakNfSXhuUkFJNGZmb1JnbFBFTmpiQ3JQOEpXUjFaSTNjTG5ZN25hQkUtdmh6Q2pxR3FVVzFvTWN2ZFQ2YlNWRnI5RGRnS2s4VV9WV2czdDBTWnBiWm1JanN5SGgwTkFMdWp0YXB4MUQ3enlaUFRPYV80YjhLSWtaLUQ1cmxhOFlJRnNXa2M0cllyRkRBZ0FCWVRj?oc=5',
    publishedAt: isoDaysAgo(1, 15, 1),
    summary: 'Berita perawatan kendaraan dari media berita untuk demo.',
    category: 'vehicle',
  },
];

const DEMO_VEHICLES: Vehicle[] = [
  {
    id: 'demo-vehicle-avanza',
    brand: 'Toyota',
    model: 'Avanza',
    category: 'MPV',
    year: 2022,
    plateNumber: 'B 1234 ZEN',
    isPrimary: true,
    lastServiceAt: '2026-05-20',
    lastOilChangeAt: '2026-05-20',
    lastTirePressureCheckAt: '2026-06-01',
    lastVehicleCheckAt: '2026-06-03T07:20:00.000Z',
    lastVehicleCheckScore: 20,
    distanceSinceServiceKm: 42,
    distanceSinceOilKm: 42,
    distanceSinceTireCheckKm: 18,
    currentTirePsi: 33,
    recommendedTirePsi: 33,
  },
  {
    id: 'demo-vehicle-brio',
    brand: 'Honda',
    model: 'Brio',
    category: 'Hatchback',
    year: 2021,
    plateNumber: 'D 5678 ZEN',
    isPrimary: false,
    lastServiceAt: '2026-04-12',
    lastOilChangeAt: '2026-04-12',
    lastTirePressureCheckAt: '2026-05-28',
    distanceSinceServiceKm: 118,
    distanceSinceOilKm: 118,
    distanceSinceTireCheckKm: 36,
    currentTirePsi: 32,
    recommendedTirePsi: 32,
  },
  {
    id: 'demo-vehicle-crv',
    brand: 'Honda',
    model: 'CR-V',
    category: 'SUV',
    year: 2020,
    plateNumber: 'B 9012 SUV',
    isPrimary: false,
    lastServiceAt: '2026-03-18',
    lastOilChangeAt: '2026-03-18',
    lastTirePressureCheckAt: '2026-05-12',
    distanceSinceServiceKm: 860,
    distanceSinceOilKm: 860,
    distanceSinceTireCheckKm: 164,
    currentTirePsi: 35,
    recommendedTirePsi: 35,
  },
];

function demoProfilePatch(user: UserProfile) {
  const ownTotals = totals(DEMO_OWN_SESSIONS);
  const demoLeaderboardEntries = demoLeaderboardEntriesFor(user);
  const friendProfiles = Object.fromEntries(
    DEMO_FRIENDS.map((friendProfile) => [
      friendProfile.uid,
      {
        uid: friendProfile.uid,
        name: friendProfile.name,
        driverID: friendProfile.driverID,
        photoURL: friendProfile.photoURL ?? null,
      },
    ]),
  );

  return {
    demoDataEnabled: true,
    demoDataVersion: DEMO_DATA_VERSION,
    demoLeaderboardEntries,
    demoCrashStats: DEMO_CRASH_STATS,
    demoCrashNews: DEMO_CRASH_NEWS,
    vehicles: DEMO_VEHICLES,
    emergencyContacts: [
      { id: 'demo-contact-family', name: 'Keluarga', phone: '+6281234567890', relation: 'Family', isPriority: true, channel: 'whatsapp' as const },
      { id: 'demo-contact-jasa-marga', name: 'Jasa Marga', phone: '14080', relation: 'Emergency Toll', isSystem: true, channel: 'phone' as const },
    ],
    driverProfile: {
      ageRange: '17-25' as const,
      gender: 'Pria' as const,
      drivingExperience: '1-3' as const,
      tollFrequency: 'sering' as const,
      speedingFrequency: 'jarang' as const,
      phoneWhileDriving: 'jarang' as const,
      hadTollAccident: false,
    },
    totalScore: Math.round(ownTotals.totalScore),
    totalTrips: ownTotals.totalTrips,
    totalDistanceKm: Number(ownTotals.totalDistanceKm.toFixed(1)),
    totalSpeedingEvents: ownTotals.totalSpeedingEvents,
    totalAggressiveEvents: ownTotals.totalAggressiveEvents,
    recentDriveHistory: DEMO_OWN_SESSIONS.slice(0, 12),
    vehicleCheckStreak: 4,
    lastVehicleCheck: '2026-06-03T07:20:00.000Z',
    friends: Array.from(new Set([...(user.friends ?? []), ...DEMO_FRIENDS.map((item) => item.uid)])),
    locationSharingEnabled: false,
    liveLocation: null,
    publicAchievementBadges: ['first_drive', 'road_regular', 'consistent'],
    incomingFriendRequests: user.incomingFriendRequests ?? [],
    outgoingFriendRequests: user.outgoingFriendRequests ?? [],
    friendRequestProfiles: {
      ...(user.friendRequestProfiles ?? {}),
      ...friendProfiles,
    },
    friendRequestDecisions: {},
  };
}

export function withDemoData(user: UserProfile) {
  return {
    ...user,
    ...demoProfilePatch(user),
    updatedAt: undefined,
  } as UserProfile;
}

export async function seedDemoData(user: UserProfile) {
  const uid = user.uid;
  const userRef = firestore().collection('users').doc(uid);
  const batch = firestore().batch();

  DEMO_OWN_SESSIONS.forEach((item) => {
    const driveRef = userRef.collection('drives').doc(item.id);
    batch.set(driveRef, {
      sessionId: item.id,
      date: item.date,
      score: item.score,
      distance: item.distance,
      duration: item.duration,
      startTime: item.startTime,
      endTime: item.endTime,
      speedingEvents: item.speedingEvents,
      aggressiveEvents: item.aggressiveEvents,
      maxSpeed: item.speedingEvents > 0 ? 116 : 96,
      createdAt: new Date(item.date),
      isDemo: true,
    }, { merge: true });
  });

  const profilePatch: Partial<UserProfile> & Record<string, any> = {
    ...demoProfilePatch(user),
    updatedAt: firestore.FieldValue.serverTimestamp(),
  };

  batch.set(userRef, profilePatch, { merge: true });
  await batch.commit();

  return {
    ...user,
    ...demoProfilePatch(user),
  } as UserProfile;
}
