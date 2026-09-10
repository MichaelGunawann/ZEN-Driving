import type { UserProfile } from '../hooks/useStore';

export type AchievementBadge = {
  id: string;
  title: string;
  detail: string;
  icon: string;
  tone: string;
  unlocked: boolean;
};

export function getAchievementBadges(user: UserProfile | null | undefined, language: string): AchievementBadge[] {
  const isId = language === 'id';
  const trips = user?.totalTrips ?? 0;
  const km = user?.totalDistanceKm ?? 0;
  const speeding = user?.totalSpeedingEvents ?? 0;
  const aggressive = user?.totalAggressiveEvents ?? 0;
  return [
    {
      id: 'first_drive',
      title: isId ? 'First Drive' : 'First Drive',
      detail: isId ? 'Perjalanan pertama selesai' : 'First trip completed',
      icon: 'flag',
      tone: '#16A34A',
      unlocked: trips >= 1,
    },
    {
      id: 'calm_driver',
      title: isId ? 'Calm Driver' : 'Calm Driver',
      detail: isId ? '3 trip tanpa agresif' : '3 trips without aggressive driving',
      icon: 'leaf',
      tone: '#0F766E',
      unlocked: trips >= 3 && aggressive === 0,
    },
    {
      id: 'speed_guardian',
      title: isId ? 'Speed Guardian' : 'Speed Guardian',
      detail: isId ? '3 trip tanpa overspeed' : '3 trips without overspeeding',
      icon: 'speedometer',
      tone: '#2563EB',
      unlocked: trips >= 3 && speeding === 0,
    },
    {
      id: 'clean_200',
      title: isId ? 'Clean 200' : 'Clean 200',
      detail: isId ? '200 km tanpa pelanggaran' : '200 km without violations',
      icon: 'ribbon',
      tone: '#D97706',
      unlocked: km >= 200 && speeding + aggressive === 0,
    },
    {
      id: 'road_regular',
      title: isId ? 'Road Regular' : 'Road Regular',
      detail: isId ? '500 km tercatat' : '500 km recorded',
      icon: 'map',
      tone: '#0284C7',
      unlocked: km >= 500,
    },
    {
      id: 'consistent',
      title: isId ? 'Consistent' : 'Consistent',
      detail: isId ? '10 perjalanan selesai' : '10 trips completed',
      icon: 'calendar',
      tone: '#DB2777',
      unlocked: trips >= 10,
    },
  ];
}

export function getPublicAchievementBadges(user: UserProfile | null | undefined, language: string) {
  const all = getAchievementBadges(user, language);
  const selected = (user?.publicAchievementBadges ?? []).slice(0, 3);
  const selectedBadges = selected
    .map((id) => all.find((badge) => badge.id === id))
    .filter(Boolean) as AchievementBadge[];
  if (selectedBadges.length > 0) return selectedBadges;
  return all.filter((badge) => badge.unlocked).slice(0, 3);
}
