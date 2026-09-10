import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  getDriveSessions,
  getFriendsLeaderboard,
  getIncomingFriendRequests,
  getOutgoingFriendRequests,
  getProfile,
  rejectFriendRequest,
  removeFriend,
  sendFriendRequestByDriverID,
  type FriendRequestItem,
} from '../../services/firebase';
import { Radius, Spacing, Typography } from '../../constants/theme';

type Session = {
  id: string;
  date: string;
  score: number;
  distance: number;
  speedingEvents: number;
  aggressiveEvents: number;
  duration?: number;
  startTime?: number;
  endTime?: number;
};

type LeaderEntry = {
  uid?: string;
  name: string;
  driverID: string;
  photoURL?: string;
  publicAchievementBadges?: string[];
  totalScore: number;
  totalTrips: number;
  totalDistanceKm?: number;
  totalSpeedingEvents?: number;
  totalAggressiveEvents?: number;
  recentDriveHistory?: Session[];
};

type MonthBlock = {
  key: string;
  rows: Session[];
  totalScore: number;
  totalDistance: number;
  speeding: number;
  aggressive: number;
};

type LeaderStats = { entry: LeaderEntry; stats: MonthBlock };

function monthKey(date: string) {
  return date.slice(0, 7);
}

function monthLabel(key: string, language: string) {
  const date = new Date(`${key}-01T00:00:00`);
  return date.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', { month: 'long', year: 'numeric' });
}

function tripDate(date: string, language: string) {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function pointsColor(points: number, colors: any) {
  return points >= 0 ? colors.primary : colors.danger;
}

function summarize(rows: Session[]): MonthBlock {
  return {
    key: rows[0] ? monthKey(rows[0].date) : '',
    rows,
    totalScore: rows.reduce((sum, item) => sum + (item.score ?? 0), 0),
    totalDistance: rows.reduce((sum, item) => sum + (item.distance ?? 0), 0),
    speeding: rows.reduce((sum, item) => sum + (item.speedingEvents ?? 0), 0),
    aggressive: rows.reduce((sum, item) => sum + (item.aggressiveEvents ?? 0), 0),
  };
}

function leaderMonthRows(entry: LeaderEntry, selectedMonth: string, selfRows: Session[], selfUid?: string) {
  const source = entry.uid === selfUid ? selfRows : (entry.recentDriveHistory ?? []);
  return source.filter((item) => monthKey(item.date) === selectedMonth);
}

function leaderMonthStats(entry: LeaderEntry, selectedMonth: string, selfRows: Session[], selfUid?: string) {
  return summarize(leaderMonthRows(entry, selectedMonth, selfRows, selfUid));
}

function rankTone(index: number, colors: any, isSelf: boolean, isDark: boolean) {
  if (isSelf) {
    return {
      border: colors.primary,
      background: isDark ? 'rgba(0, 230, 118, 0.16)' : 'rgba(0, 166, 86, 0.12)',
      badge: colors.primary,
      badgeText: colors.textOnPrimary,
      icon: 'person-circle' as const,
    };
  }
  if (index === 0) {
    return isDark
      ? { border: '#B7791F', background: 'rgba(183, 121, 31, 0.20)', badge: '#D69E2E', badgeText: '#111827', icon: 'trophy' as const }
      : { border: '#D97706', background: '#FFF8E6', badge: '#F59E0B', badgeText: '#241A00', icon: 'trophy' as const };
  }
  if (index === 1) {
    return isDark
      ? { border: '#64748B', background: 'rgba(100, 116, 139, 0.22)', badge: '#94A3B8', badgeText: '#111827', icon: 'medal' as const }
      : { border: '#94A3B8', background: '#F6F8FB', badge: '#94A3B8', badgeText: '#111827', icon: 'medal' as const };
  }
  if (index === 2) {
    return isDark
      ? { border: '#9A5A24', background: 'rgba(154, 90, 36, 0.22)', badge: '#C47A2C', badgeText: '#241000', icon: 'ribbon' as const }
      : { border: '#C47A2C', background: '#FFF5EC', badge: '#C47A2C', badgeText: '#241000', icon: 'ribbon' as const };
  }
  return { border: colors.border, background: colors.surfaceElevated, badge: colors.border, badgeText: colors.textSecondary, icon: 'ellipse' as const };
}

function sessionHours(session: Session) {
  if (Number.isFinite(session.duration)) return Math.max(0, (session.duration ?? 0) / 3600);
  if (session.startTime && session.endTime) return Math.max(0, (session.endTime - session.startTime) / 3600000);
  return 0;
}

function cleanDriveHours(rows: Session[]) {
  return rows
    .filter((item) => (item.speedingEvents ?? 0) + (item.aggressiveEvents ?? 0) === 0)
    .reduce((sum, item) => sum + sessionHours(item), 0);
}

function rankFromPoints(points: number, language: string) {
  const tiers = [
    { name: language === 'id' ? 'Rookie Driver' : 'Rookie Driver', min: 0, next: 150, color: '#64748B', icon: 'shield-outline' as const },
    { name: language === 'id' ? 'Bronze Driver' : 'Bronze Driver', min: 150, next: 400, color: '#B7791F', icon: 'shield-outline' as const },
    { name: language === 'id' ? 'Silver Driver' : 'Silver Driver', min: 400, next: 800, color: '#94A3B8', icon: 'shield-half-outline' as const },
    { name: language === 'id' ? 'Gold Driver' : 'Gold Driver', min: 800, next: 1250, color: '#F59E0B', icon: 'shield-checkmark' as const },
    { name: language === 'id' ? 'Platinum Driver' : 'Platinum Driver', min: 1250, next: 2000, color: '#38BDF8', icon: 'diamond-outline' as const },
    { name: language === 'id' ? 'Zen Master' : 'Zen Master', min: 2000, next: 2000, color: '#C99700', icon: 'sparkles' as const },
  ];
  const tier = [...tiers].reverse().find((item) => points >= item.min) ?? tiers[0];
  const progress = Math.max(0, Math.min(1, (points - tier.min) / Math.max(1, tier.next - tier.min)));
  return { ...tier, progress, remaining: Math.max(0, tier.next - points) };
}

function monthlyBadges(month: MonthBlock | undefined, language: string) {
  const rows = month?.rows ?? [];
  const totalDistance = month?.totalDistance ?? 0;
  const violations = (month?.speeding ?? 0) + (month?.aggressive ?? 0);
  const cleanTrips = rows.filter((item) => (item.speedingEvents ?? 0) + (item.aggressiveEvents ?? 0) === 0).length;
  const cleanHours = cleanDriveHours(rows);
  const isId = language === 'id';
  return [
    {
      id: 'clean_200',
      icon: 'ribbon' as const,
      title: isId ? 'Clean 200' : 'Clean 200',
      detail: isId ? '200 km tanpa pelanggaran bulan ini' : '200 km without violations this month',
      unlocked: totalDistance >= 200 && violations === 0,
    },
    {
      id: 'first_drive',
      icon: 'flag' as const,
      title: isId ? 'First Drive' : 'First Drive',
      detail: isId ? 'Perjalanan pertama selesai' : 'First trip completed',
      unlocked: rows.length >= 1,
    },
    {
      id: 'speed_guardian',
      icon: 'speedometer' as const,
      title: isId ? 'Speed Guardian' : 'Speed Guardian',
      detail: isId ? '3 trip tanpa overspeed' : '3 trips without overspeeding',
      unlocked: cleanTrips >= 3 && (month?.speeding ?? 0) === 0,
    },
    {
      id: 'road_regular',
      icon: 'map' as const,
      title: isId ? 'Road Regular' : 'Road Regular',
      detail: isId ? '500 km tercatat' : '500 km recorded',
      unlocked: totalDistance >= 500,
    },
    {
      id: 'consistent',
      icon: 'calendar' as const,
      title: isId ? 'Consistent' : 'Consistent',
      detail: isId ? '8 perjalanan bulan ini' : '8 trips this month',
      unlocked: rows.length >= 8,
    },
  ];
}

function chooseFriendBadges(stats: MonthBlock | null, entry: LeaderEntry | null, language: string) {
  if (!stats || !entry) return [];
  const all = monthlyBadges(stats, language);
  const byId = new Map(all.map((badge) => [badge.id, badge]));
  const selected = (entry.publicAchievementBadges ?? [])
    .map((id) => byId.get(id))
    .filter(Boolean) as ReturnType<typeof monthlyBadges>;
  const base = selected.length > 0 ? selected : all.filter((badge) => badge.unlocked);
  const merged = [...base];
  all.forEach((badge) => {
    if (merged.length >= 3) return;
    if (!merged.some((item) => item.id === badge.id)) merged.push(badge);
  });
  return merged.slice(0, 3);
}

function requestToLeaderEntry(request: FriendRequestItem): LeaderEntry {
  return {
    uid: request.uid,
    name: request.name,
    driverID: request.driverID,
    photoURL: request.photoURL,
    publicAchievementBadges: ['first_drive', 'speed_guardian', 'consistent'],
    totalScore: 0,
    totalTrips: 0,
    totalDistanceKm: 0,
    totalSpeedingEvents: 0,
    totalAggressiveEvents: 0,
    recentDriveHistory: [],
  };
}

export default function ProgressScreen() {
  const { t, i18n } = useTranslation();
  const { colors, isDark } = useTheme();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [leaders, setLeaders] = useState<LeaderEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<'leaderboard' | 'records' | null>(null);
  const [selectedLeaderboardMonth, setSelectedLeaderboardMonth] = useState('');
  const [selectedRecordMonth, setSelectedRecordMonth] = useState('');
  const [monthPickerMode, setMonthPickerMode] = useState<'leaderboard' | 'records' | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<LeaderEntry | null>(null);
  const [removing, setRemoving] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showFriendCenter, setShowFriendCenter] = useState(false);
  const [friendID, setFriendID] = useState('');
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [friendCenterLoading, setFriendCenterLoading] = useState(false);
  const [friendActionBusy, setFriendActionBusy] = useState(false);
  const language = i18n.language === 'id' ? 'id' : 'en';
  const selfLabel = language === 'id' ? 'Anda' : 'You';

  useEffect(() => {
    let mounted = true;
    if (!user) {
      setLoading(false);
      return () => { mounted = false; };
    }
    setLoading(true);
    Promise.all([
      getDriveSessions(user.uid, 1000).catch(() => []),
      getFriendsLeaderboard(user.uid).catch(() => []),
    ])
      .then(([driveRows, leaderRows]) => {
        if (!mounted) return;
        setSessions((driveRows as Session[]).sort((a, b) => b.date.localeCompare(a.date)));
        setLeaders(leaderRows as LeaderEntry[]);
      })
      .finally(() => mounted && setLoading(false));
    return () => { mounted = false; };
  }, [user?.uid]);

  const displaySessions = useMemo(() => {
    const merged = new Map<string, Session>();
    sessions.forEach((session) => merged.set(session.id, session));
    if (user?.demoDataEnabled) {
      (user.recentDriveHistory ?? []).forEach((session: Session) => merged.set(session.id, session));
    }
    return Array.from(merged.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [sessions, user?.demoDataEnabled, user?.recentDriveHistory]);

  const months = useMemo(() => {
    const map: Record<string, Session[]> = {};
    displaySessions.forEach((session) => {
      const key = monthKey(session.date);
      if (!map[key]) map[key] = [];
      map[key].push(session);
    });
    return Object.entries(map)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, rows]) => ({ ...summarize(rows), key }));
  }, [displaySessions]);

  const profilePhotoByUid = useMemo(() => {
    const map = new Map<string, string>();
    if (user?.uid && user.photoURL) map.set(user.uid, user.photoURL);
    Object.entries(user?.friendRequestProfiles ?? {}).forEach(([uid, profile]) => {
      if (profile?.photoURL) map.set(uid, profile.photoURL);
    });
    [...leaders, ...(user?.demoLeaderboardEntries ?? [])].forEach((entry: LeaderEntry) => {
      if (entry.uid && entry.photoURL) map.set(entry.uid, entry.photoURL);
    });
    [...incomingRequests, ...outgoingRequests].forEach((request) => {
      if (request.uid && request.photoURL) map.set(request.uid, request.photoURL);
    });
    return map;
  }, [
    incomingRequests,
    leaders,
    outgoingRequests,
    user?.demoLeaderboardEntries,
    user?.friendRequestProfiles,
    user?.photoURL,
    user?.uid,
  ]);

  const profilePhotoUrls = useMemo(() => Array.from(new Set(profilePhotoByUid.values())), [profilePhotoByUid]);

  useEffect(() => {
    profilePhotoUrls.forEach((url) => {
      Image.prefetch(url).catch(() => {});
    });
  }, [profilePhotoUrls]);

  const withCachedPhoto = (entry: LeaderEntry): LeaderEntry => {
    const cachedPhoto = entry.photoURL ?? (entry.uid ? profilePhotoByUid.get(entry.uid) : undefined);
    return cachedPhoto && cachedPhoto !== entry.photoURL ? { ...entry, photoURL: cachedPhoto } : entry;
  };

  const withCachedRequestPhoto = (request: FriendRequestItem): FriendRequestItem => {
    const cachedPhoto = request.photoURL ?? (request.uid ? profilePhotoByUid.get(request.uid) : undefined);
    return cachedPhoto && cachedPhoto !== request.photoURL ? { ...request, photoURL: cachedPhoto } : request;
  };

  const visibleLeaders = useMemo<LeaderEntry[]>(() => {
    const merged = new Map<string, LeaderEntry>();
    leaders.forEach((entry) => {
      const key = entry.uid ?? entry.driverID;
      if (key) merged.set(key, entry);
    });
    if (user?.demoDataEnabled) {
      (user.demoLeaderboardEntries ?? []).forEach((entry: LeaderEntry) => {
        const key = entry.uid ?? entry.driverID;
        if (key && !merged.has(key)) merged.set(key, entry);
      });
    }
    return Array.from(merged.values()).map(withCachedPhoto);
  }, [leaders, profilePhotoByUid, user?.demoDataEnabled, user?.demoLeaderboardEntries]);

  const leaderboardMonths = useMemo(() => {
    const keys = new Set(months.map((month) => month.key));
    visibleLeaders.forEach((entry) => {
      (entry.recentDriveHistory ?? []).forEach((item) => keys.add(monthKey(item.date)));
    });
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [months, visibleLeaders]);

  const recordMonths = useMemo(() => months.map((month) => month.key), [months]);

  useEffect(() => {
    if (!selectedLeaderboardMonth && leaderboardMonths.length > 0) setSelectedLeaderboardMonth(leaderboardMonths[0]);
  }, [leaderboardMonths, selectedLeaderboardMonth]);

  useEffect(() => {
    if (!selectedRecordMonth && recordMonths.length > 0) setSelectedRecordMonth(recordMonths[0]);
  }, [recordMonths, selectedRecordMonth]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (monthPickerMode) {
        setMonthPickerMode(null);
        return true;
      }
      if (selectedFriend) {
        setSelectedFriend(null);
        return true;
      }
      if (showInfo) {
        setShowInfo(false);
        return true;
      }
      if (showFriendCenter) {
        setShowFriendCenter(false);
        return true;
      }
      if (expanded) {
        setExpanded(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [monthPickerMode, selectedFriend, showInfo, showFriendCenter, expanded]);

  const uniqueFriendRequests = (requests: FriendRequestItem[]) => {
    const seen = new Set<string>();
    return requests.filter((request) => {
      const key = request.uid || request.driverID || request.requestId;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const refreshFriendCenter = async (profileOverride?: typeof user) => {
    const baseProfile = profileOverride ?? user;
    if (!baseProfile?.uid) return;
    setFriendCenterLoading(true);
    try {
      const [incoming, outgoing, freshProfile] = await Promise.all([
        getIncomingFriendRequests(baseProfile.uid).catch(() => []),
        getOutgoingFriendRequests(baseProfile.uid).catch(() => []),
        getProfile(baseProfile.uid).catch(() => null),
      ]);
      if (freshProfile) setUser(freshProfile);
      setIncomingRequests(uniqueFriendRequests(incoming));
      setOutgoingRequests(uniqueFriendRequests(outgoing));
    } finally {
      setFriendCenterLoading(false);
    }
  };

  const openFriendCenter = () => {
    setShowFriendCenter(true);
    refreshFriendCenter();
  };

  const refreshProgressData = async () => {
    if (!user?.uid) return;
    const [driveRows, leaderRows, fresh] = await Promise.all([
      getDriveSessions(user.uid, 1000).catch(() => sessions),
      getFriendsLeaderboard(user.uid).catch(() => leaders),
      getProfile(user.uid).catch(() => null),
    ]);
    setSessions((driveRows as Session[]).sort((a, b) => b.date.localeCompare(a.date)));
    setLeaders(leaderRows as LeaderEntry[]);
    if (fresh) setUser(fresh);
  };

  const handleSendFriendRequest = async () => {
    if (!user?.uid || !friendID.trim()) return;
    setFriendActionBusy(true);
    try {
      const result = await sendFriendRequestByDriverID(user.uid, friendID.trim().toUpperCase());
      setFriendID('');
      if ((result.status === 'pending' || result.status === 'pending-local') && result.uid) {
        const optimisticRequest: FriendRequestItem = {
          uid: result.uid,
          requestId: `${user.uid}_${result.uid}`,
          requesterUid: user.uid,
          targetUid: result.uid,
          direction: 'outgoing',
          name: result.name,
          driverID: result.driverID ?? friendID.trim().toUpperCase(),
          photoURL: result.photoURL,
        };
        setOutgoingRequests((prev) =>
          prev.some((item) => item.uid === optimisticRequest.uid)
            ? prev
            : [optimisticRequest, ...prev],
        );
      }
      await Promise.all([refreshFriendCenter(user), refreshProgressData()]);
      if (result.status === 'already-friends') Alert.alert(t('alreadyFriends'), result.name);
      else if (result.status === 'accepted') Alert.alert(t('friendRequestAccepted'), `${result.name} ${t('friendRequestAcceptedMsg')}`);
      else Alert.alert(t('friendRequestSent'), `${result.name} ${t('friendRequestSentMsg')}`);
    } catch {
      Alert.alert(t('notFound'), t('driverIDNotFound'));
    } finally {
      setFriendActionBusy(false);
    }
  };

  const handleIncomingRequest = async (request: FriendRequestItem, accept: boolean) => {
    if (!user?.uid) return;
    setFriendActionBusy(true);
    try {
      if (accept) await acceptFriendRequest(user.uid, request.uid, request.requestId);
      else await rejectFriendRequest(user.uid, request.uid, request.requestId);
      await Promise.all([refreshFriendCenter(), refreshProgressData()]);
    } catch {
      Alert.alert('Error', 'Could not update friend request. Try again.');
    } finally {
      setFriendActionBusy(false);
    }
  };

  const handleCancelRequest = async (request: FriendRequestItem) => {
    if (!user?.uid) return;
    setFriendActionBusy(true);
    try {
      await cancelFriendRequest(user.uid, request.uid, request.requestId);
      await Promise.all([refreshFriendCenter(), refreshProgressData()]);
    } catch {
      Alert.alert('Error', 'Could not cancel request. Try again.');
    } finally {
      setFriendActionBusy(false);
    }
  };

  const leaderboardMonth = selectedLeaderboardMonth || leaderboardMonths[0] || '';
  const recordMonthKey = selectedRecordMonth || recordMonths[0] || '';
  const currentMonth = months.find((month) => month.key === recordMonthKey) ?? months[0];
  const monthlyLeaders = useMemo<LeaderStats[]>(() => (
    visibleLeaders
      .map((entry) => ({ entry, stats: leaderMonthStats(entry, leaderboardMonth, displaySessions, user?.uid) }))
      .sort((a, b) => b.stats.totalScore - a.stats.totalScore)
  ), [visibleLeaders, leaderboardMonth, displaySessions, user?.uid]);
  const topLeaders = monthlyLeaders.slice(0, 5);
  const selectedStats = selectedFriend
    ? leaderMonthStats(selectedFriend, leaderboardMonth, displaySessions, user?.uid)
    : null;
  const selectedLeaderIndex = selectedFriend
    ? monthlyLeaders.findIndex((item) =>
      (selectedFriend.uid && item.entry.uid === selectedFriend.uid) ||
      item.entry.driverID === selectedFriend.driverID)
    : -1;
  const selectedRank = selectedStats ? rankFromPoints(selectedStats.totalScore, language) : null;
  const selectedBadges = chooseFriendBadges(selectedStats, selectedFriend, language);
  const selectedModalTone = selectedRank?.name === 'Zen Master'
    ? {
        border: '#EAB308',
        background: isDark ? '#181205' : '#FFF7D6',
      }
    : null;

  const handleRemoveFriend = () => {
    if (!user?.uid || !selectedFriend?.uid || selectedFriend.uid === user.uid) return;
    Alert.alert(t('removeFriend'), t('removeFriendConfirm', { name: selectedFriend.name }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('removeFriend'),
        style: 'destructive',
        onPress: async () => {
          setRemoving(true);
          try {
            await removeFriend(user.uid, selectedFriend.uid!);
            setLeaders((prev) => prev.filter((item) => item.uid !== selectedFriend.uid));
            const fresh = await getProfile(user.uid).catch(() => null);
            if (fresh) setUser(fresh);
            setSelectedFriend(null);
          } catch {
            Alert.alert('Error', 'Could not remove friend. Try again.');
          } finally {
            setRemoving(false);
          }
        },
      },
    ]);
  };

  const chooseMonth = (key: string) => {
    if (monthPickerMode === 'leaderboard') setSelectedLeaderboardMonth(key);
    if (monthPickerMode === 'records') setSelectedRecordMonth(key);
    setMonthPickerMode(null);
  };

  const pickerMonths = monthPickerMode === 'records' ? recordMonths : leaderboardMonths;
  const pickerSelected = monthPickerMode === 'records' ? recordMonthKey : leaderboardMonth;
  const monthlyRank = rankFromPoints(currentMonth?.totalScore ?? 0, language);
  const badges = monthlyBadges(currentMonth, language);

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
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('progress')}</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
            onPress={() => setShowInfo(true)}
          >
            <Ionicons name="information" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
            onPress={openFriendCenter}
          >
            <Ionicons name="person-add" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {false && <View style={[styles.rankPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.rankTop}>
            <View style={[styles.rankIcon, { backgroundColor: monthlyRank.color + '22' }]}>
              <Ionicons name={monthlyRank.icon as any} size={24} color={monthlyRank.color} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.rankTitle, { color: colors.textPrimary }]}>{monthlyRank.name}</Text>
              <Text style={[styles.rankSub, { color: colors.textMuted }]}>
                {language === 'id'
                  ? `${Math.max(0, Math.round(currentMonth?.totalScore ?? 0))} poin bulan ini`
                  : `${Math.max(0, Math.round(currentMonth?.totalScore ?? 0))} points this month`}
              </Text>
            </View>
            <Text style={[styles.rankNext, { color: monthlyRank.color }]}>
              {monthlyRank.remaining === 0 ? 'MAX' : `+${Math.round(monthlyRank.remaining)}`}
            </Text>
          </View>
          <View style={[styles.rankTrack, { backgroundColor: colors.border }]}>
            <View style={[styles.rankFill, { width: `${monthlyRank.progress * 100}%`, backgroundColor: monthlyRank.color }]} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.badgeRail}>
            {badges.map((badge) => (
              <View
                key={badge.id}
                style={[
                  styles.badgeChip,
                  { backgroundColor: badge.unlocked ? colors.primary + '18' : colors.surfaceElevated, borderColor: badge.unlocked ? colors.primary : colors.border },
                ]}
              >
                <Ionicons name={badge.icon as any} size={16} color={badge.unlocked ? colors.primary : colors.textMuted} />
                <View style={{ minWidth: 0 }}>
                  <Text style={[styles.badgeTitle, { color: badge.unlocked ? colors.primary : colors.textSecondary }]}>{badge.title}</Text>
                  <Text style={[styles.badgeDetail, { color: colors.textMuted }]} numberOfLines={1}>{badge.detail}</Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>}

        <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.panelHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>{t('friendLeaderboard')}</Text>
              <Text style={[styles.panelSub, { color: colors.textMuted }]}>{t('topFiveFriends')}</Text>
            </View>
            <TouchableOpacity style={[styles.expandBtn, { borderColor: colors.border }]} onPress={() => setExpanded('leaderboard')}>
              <Ionicons name="expand-outline" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <MonthButton
            label={leaderboardMonth ? monthLabel(leaderboardMonth, language) : '-'}
            colors={colors}
            onPress={() => setMonthPickerMode('leaderboard')}
          />
          {topLeaders.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('noFriendsYet')}</Text>
          ) : (
            <View style={styles.topLeaderList}>
              {topLeaders.map((item, index) => (
                <LeaderRow
                  key={item.entry.uid ?? item.entry.driverID}
                  item={item}
                  index={index}
                  isSelf={item.entry.uid === user?.uid}
                  selfLabel={selfLabel}
                  colors={colors}
                  isDark={isDark}
                  t={t}
                  onPress={() => setSelectedFriend(withCachedPhoto(item.entry))}
                />
              ))}
            </View>
          )}
        </View>

        <View style={[styles.panel, styles.recordsPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.panelHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>{t('drivingRecords')}</Text>
              <Text style={[styles.panelSub, { color: colors.textMuted }]}>{t('allMonths')}</Text>
            </View>
            <TouchableOpacity style={[styles.expandBtn, { borderColor: colors.border }]} onPress={() => setExpanded('records')}>
              <Ionicons name="expand-outline" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <MonthButton
            label={recordMonthKey ? monthLabel(recordMonthKey, language) : '-'}
            colors={colors}
            onPress={() => setMonthPickerMode('records')}
          />
          {currentMonth ? (
            <>
              <View style={styles.metricGrid}>
                <Metric label={t('points')} value={`${currentMonth.totalScore >= 0 ? '+' : ''}${Math.round(currentMonth.totalScore)}`} color={pointsColor(currentMonth.totalScore, colors)} colors={colors} />
                <Metric label={t('kmTotal')} value={`${currentMonth.totalDistance.toFixed(1)} km`} colors={colors} large />
                <Metric label={t('totalTrips')} value={`${currentMonth.rows.length}`} colors={colors} />
              </View>
              {currentMonth.rows.slice(0, 4).map((session) => (
                <TripRow key={session.id} session={session} language={language} colors={colors} t={t} />
              ))}
            </>
          ) : (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('noDataYet')}</Text>
          )}
        </View>
      </ScrollView>

      <Modal visible={expanded !== null} animationType="slide">
        <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {expanded === 'leaderboard' ? t('friendLeaderboard') : t('drivingRecords')}
            </Text>
            <TouchableOpacity style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface }]} onPress={() => setExpanded(null)}>
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.scroll}>
            <MonthButton
              label={expanded === 'leaderboard'
                ? (leaderboardMonth ? monthLabel(leaderboardMonth, language) : '-')
                : (recordMonthKey ? monthLabel(recordMonthKey, language) : '-')}
              colors={colors}
              onPress={() => setMonthPickerMode(expanded)}
              large
            />

            {expanded === 'leaderboard' && monthlyLeaders.map((item, index) => (
              <LeaderRow
                key={item.entry.uid ?? item.entry.driverID}
                item={item}
                index={index}
                isSelf={item.entry.uid === user?.uid}
                selfLabel={selfLabel}
                colors={colors}
                isDark={isDark}
                t={t}
                expanded
                onPress={() => setSelectedFriend(withCachedPhoto(item.entry))}
              />
            ))}

            {expanded === 'records' && currentMonth && (
              <View style={[styles.monthBlock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.monthTitle, { color: colors.textPrimary }]}>{monthLabel(currentMonth.key, language)}</Text>
                <View style={styles.metricGrid}>
                  <Metric label={t('points')} value={`${currentMonth.totalScore >= 0 ? '+' : ''}${Math.round(currentMonth.totalScore)}`} color={pointsColor(currentMonth.totalScore, colors)} colors={colors} />
                  <Metric label={t('kmTotal')} value={`${currentMonth.totalDistance.toFixed(1)} km`} colors={colors} large />
                  <Metric label={t('totalTrips')} value={`${currentMonth.rows.length}`} colors={colors} />
                </View>
                {currentMonth.rows.map((session) => <TripRow key={session.id} session={session} language={language} colors={colors} t={t} />)}
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal visible={monthPickerMode !== null} transparent animationType="fade">
        <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setMonthPickerMode(null)}>
          <TouchableOpacity activeOpacity={1} style={[styles.pickerCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <View style={styles.pickerTop}>
              <Text style={[styles.pickerTitle, { color: colors.textPrimary }]}>
                {language === 'id' ? 'Pilih bulan' : 'Choose month'}
              </Text>
              <TouchableOpacity onPress={() => setMonthPickerMode(null)}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              {pickerMonths.map((key) => {
                const active = key === pickerSelected;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.monthOption,
                      { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary + '18' : colors.surface },
                    ]}
                    onPress={() => chooseMonth(key)}
                  >
                    <View>
                      <Text style={[styles.monthOptionTitle, { color: active ? colors.primary : colors.textPrimary }]}>{monthLabel(key, language)}</Text>
                      <Text style={[styles.monthOptionSub, { color: colors.textMuted }]}>{key}</Text>
                    </View>
                    {active && <Ionicons name="checkmark-circle" size={20} color={colors.primary} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal visible={showFriendCenter} transparent animationType="fade">
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowFriendCenter(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.friendCenterCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <View style={styles.friendCenterTop}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.friendCenterTitle, { color: colors.textPrimary }]}>{t('friendCenter')}</Text>
                <Text style={[styles.friendCenterSub, { color: colors.textMuted }]}>
                  {language === 'id' ? 'Tambah teman tanpa keluar halaman' : 'Add friends without leaving this page'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowFriendCenter(false)}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.friendAddBox, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <TextInput
                value={friendID}
                onChangeText={setFriendID}
                placeholder={t('enterDriverID')}
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                style={[styles.friendAddInput, { color: colors.textPrimary }]}
              />
              <TouchableOpacity
                style={[styles.friendAddBtn, { backgroundColor: colors.primary, opacity: friendActionBusy ? 0.55 : 1 }]}
                onPress={handleSendFriendRequest}
                disabled={friendActionBusy}
              >
                {friendActionBusy ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Ionicons name="send" size={17} color={colors.textOnPrimary} />}
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.friendCenterScroll} showsVerticalScrollIndicator={false} nestedScrollEnabled>
              {friendCenterLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: Spacing.lg }} />
              ) : (
                <>
                  <Text style={[styles.friendRequestSection, { color: colors.textPrimary }]}>{t('incomingRequests')}</Text>
                  {incomingRequests.length === 0 ? (
                    <Text style={[styles.friendRequestEmpty, { color: colors.textMuted }]}>{t('noIncomingRequests')}</Text>
                  ) : incomingRequests.map((rawRequest) => {
                    const request = withCachedRequestPhoto(rawRequest);
                    return (
                      <FriendRequestRow
                        key={`in-${request.requestId}`}
                        request={request}
                        colors={colors}
                        t={t}
                        mode="incoming"
                        disabled={friendActionBusy}
                        onProfile={() => {
                          setShowFriendCenter(false);
                          setSelectedFriend(withCachedPhoto(requestToLeaderEntry(request)));
                        }}
                        onAccept={() => handleIncomingRequest(request, true)}
                        onDecline={() => handleIncomingRequest(request, false)}
                      />
                    );
                  })}

                  <Text style={[styles.friendRequestSection, { color: colors.textPrimary }]}>{t('sentRequests')}</Text>
                  {outgoingRequests.length === 0 ? (
                    <Text style={[styles.friendRequestEmpty, { color: colors.textMuted }]}>{t('noSentRequests')}</Text>
                  ) : outgoingRequests.map((rawRequest) => {
                    const request = withCachedRequestPhoto(rawRequest);
                    return (
                      <FriendRequestRow
                        key={`out-${request.requestId}`}
                        request={request}
                        colors={colors}
                        t={t}
                        mode="outgoing"
                        disabled={friendActionBusy}
                        onProfile={() => {
                          setShowFriendCenter(false);
                          setSelectedFriend(withCachedPhoto(requestToLeaderEntry(request)));
                        }}
                        onCancel={() => handleCancelRequest(request)}
                      />
                    );
                  })}
                </>
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal visible={!!selectedFriend} transparent animationType="fade">
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelectedFriend(null)}>
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.friendModal,
              {
                backgroundColor: selectedModalTone?.background ?? colors.surfaceElevated,
                borderColor: selectedModalTone?.border ?? colors.border,
              },
            ]}
          >
            {selectedFriend && selectedStats && (
              <>
                <View style={styles.friendModalTop}>
                  <View style={[styles.friendAvatar, { backgroundColor: colors.primary + '22' }]}>
                    {selectedFriend.photoURL ? (
                      <Image source={{ uri: selectedFriend.photoURL }} style={styles.friendAvatarImage} />
                    ) : (
                      <Text style={[styles.friendAvatarText, { color: colors.primary }]}>{(selectedFriend.name?.[0] ?? '?').toUpperCase()}</Text>
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.friendName, { color: colors.textPrimary }]} numberOfLines={1}>{selectedFriend.name}</Text>
                    <Text style={[styles.friendId, { color: colors.textMuted }]} selectable>{selectedFriend.driverID}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedFriend(null)}>
                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.friendPeriod, { color: colors.textMuted }]}>{leaderboardMonth ? monthLabel(leaderboardMonth, language) : t('allMonths')}</Text>
                {selectedRank && (
                  <View style={[styles.friendRankStrip, { borderColor: selectedRank.color + '66', backgroundColor: selectedRank.color + '18' }]}>
                    <Ionicons name={selectedRank.icon as any} size={17} color={selectedRank.color} />
                    <Text style={[styles.friendRankText, { color: colors.textPrimary }]} numberOfLines={1}>{selectedRank.name}</Text>
                    {selectedLeaderIndex >= 0 && (
                      <Text style={[styles.friendRankNo, { color: selectedRank.color }]}>#{selectedLeaderIndex + 1}</Text>
                    )}
                  </View>
                )}
                {selectedBadges.length > 0 && (
                  <View style={styles.friendBadgeRail}>
                    {selectedBadges.map((badge) => (
                      <View key={badge.id} style={[styles.friendBadgeChip, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                        <View style={[styles.friendBadgeIcon, { backgroundColor: colors.primary }]}>
                          <Ionicons name={badge.icon as any} size={12} color={colors.textOnPrimary} style={{ transform: [{ rotate: '-45deg' }] }} />
                        </View>
                        <Text style={[styles.friendBadgeText, { color: colors.textPrimary }]} numberOfLines={1}>{badge.title}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <View style={styles.metricGrid}>
                  <Metric label={t('points')} value={`${Math.round(selectedStats.totalScore)}`} color={pointsColor(selectedStats.totalScore, colors)} colors={colors} />
                  <Metric label={t('kmTotal')} value={`${selectedStats.totalDistance.toFixed(1)} km`} colors={colors} large />
                  <Metric label={t('totalTrips')} value={`${selectedStats.rows.length}`} colors={colors} />
                </View>
                <View style={[styles.behaviorBox, { borderColor: colors.border }]}>
                  <MiniBehavior label={t('overspeedingEvents')} value={selectedStats.speeding} color={colors.danger} />
                  <View style={[styles.behaviorDivider, { backgroundColor: colors.border }]} />
                  <MiniBehavior label={t('aggressiveEvents')} value={selectedStats.aggressive} color={colors.warning} />
                </View>
                <View style={styles.friendHistoryBlock}>
                  <Text style={[styles.friendHistoryTitle, { color: colors.textPrimary }]}>{t('drivingRecords')}</Text>
                  <ScrollView
                    style={styles.friendHistoryScroll}
                    contentContainerStyle={selectedStats.rows.length === 0 ? styles.friendHistoryEmpty : undefined}
                    showsVerticalScrollIndicator={false}
                    nestedScrollEnabled
                  >
                    {selectedStats.rows.length === 0 ? (
                      <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('noDataYet')}</Text>
                    ) : selectedStats.rows.map((session) => (
                      <TripRow key={session.id} session={session} language={language} colors={colors} t={t} />
                    ))}
                  </ScrollView>
                </View>
                {selectedFriend.uid && selectedFriend.uid !== user?.uid && (
                  <TouchableOpacity style={[styles.removeBtn, { borderColor: colors.danger, opacity: removing ? 0.5 : 1 }]} onPress={handleRemoveFriend} disabled={removing}>
                    {removing ? <ActivityIndicator size="small" color={colors.danger} /> : <Ionicons name="trash-outline" size={17} color={colors.danger} />}
                    <Text style={[styles.removeBtnText, { color: colors.danger }]}>{t('removeFriend')}</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal visible={showInfo} transparent animationType="fade">
        <TouchableOpacity style={styles.infoOverlay} activeOpacity={1} onPress={() => setShowInfo(false)}>
          <View style={[styles.infoCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Text style={[styles.infoTitle, { color: colors.textPrimary }]}>{t('howPointsWork')}</Text>
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>{t('pointsExplanation')}</Text>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

function MonthButton({ label, colors, onPress, large }: { label: string; colors: any; onPress: () => void; large?: boolean }) {
  return (
    <TouchableOpacity
      style={[styles.monthButton, large && styles.monthButtonLarge, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
      onPress={onPress}
      activeOpacity={0.86}
    >
      <View style={[styles.monthButtonIcon, { backgroundColor: colors.primary + '18' }]}>
        <Ionicons name="calendar" size={16} color={colors.primary} />
      </View>
      <Text style={[styles.monthButtonText, { color: colors.textPrimary }]} numberOfLines={1}>{label}</Text>
      <Ionicons name="chevron-down" size={17} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

function FriendRequestRow({
  request,
  colors,
  t,
  mode,
  disabled,
  onProfile,
  onAccept,
  onDecline,
  onCancel,
}: {
  request: FriendRequestItem;
  colors: any;
  t: (key: string) => string;
  mode: 'incoming' | 'outgoing';
  disabled?: boolean;
  onProfile: () => void;
  onAccept?: () => void;
  onDecline?: () => void;
  onCancel?: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.requestRow, { borderColor: colors.border, backgroundColor: colors.surface }]}
      activeOpacity={0.86}
      onPress={onProfile}
    >
      <View style={[styles.requestAvatar, { backgroundColor: colors.primary + '22' }]}>
        {request.photoURL ? (
          <Image source={{ uri: request.photoURL }} style={styles.requestAvatarImage} />
        ) : (
          <Text style={[styles.requestAvatarText, { color: colors.primary }]}>
            {(request.name?.[0] ?? '?').toUpperCase()}
          </Text>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.requestName, { color: colors.textPrimary }]} numberOfLines={1}>{request.name}</Text>
        <Text style={[styles.requestId, { color: colors.textMuted }]} numberOfLines={1}>{request.driverID}</Text>
      </View>
      {mode === 'incoming' ? (
        <View style={styles.requestActions}>
          <TouchableOpacity style={[styles.requestIconBtn, { backgroundColor: colors.primary }]} onPress={onAccept} disabled={disabled}>
            <Ionicons name="checkmark" size={15} color={colors.textOnPrimary} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.requestIconBtn, { backgroundColor: colors.danger }]} onPress={onDecline} disabled={disabled}>
            <Ionicons name="close" size={15} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={[styles.requestCancelBtn, { borderColor: colors.border }]} onPress={onCancel} disabled={disabled}>
          <Ionicons name="trash-outline" size={15} color={colors.danger} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
}

function LeaderRow({
  item, index, isSelf, selfLabel, colors, isDark, t, onPress, expanded,
}: {
  item: LeaderStats;
  index: number;
  isSelf: boolean;
  selfLabel: string;
  colors: any;
  isDark: boolean;
  t: (key: string) => string;
  onPress: () => void;
  expanded?: boolean;
}) {
  const tone = rankTone(index, colors, isSelf, isDark);
  return (
    <TouchableOpacity
      activeOpacity={0.86}
      style={[
        styles.leaderLine,
        expanded && styles.leaderLineExpanded,
        { backgroundColor: tone.background, borderColor: tone.border },
      ]}
      onPress={onPress}
    >
      <View style={[styles.rankBadge, { backgroundColor: tone.badge }]}>
        {index < 3 || isSelf ? (
          <Ionicons name={tone.icon as any} size={15} color={tone.badgeText} />
        ) : (
          <Text style={[styles.rankText, { color: tone.badgeText }]}>{index + 1}</Text>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.leaderNameLine}>
          <Text style={[styles.leaderName, expanded && styles.leaderNameExpanded, { color: colors.textPrimary }]} numberOfLines={1}>
            {item.entry.name}
          </Text>
          {isSelf && (
            <View style={[styles.selfPill, { backgroundColor: colors.primary }]}>
              <Text style={[styles.selfPillText, { color: colors.textOnPrimary }]}>{selfLabel}</Text>
            </View>
          )}
        </View>
        <Text style={[styles.leaderMeta, { color: colors.textMuted }]} numberOfLines={1}>
          {`${item.stats.rows.length} ${t('trips')} | ${item.stats.totalDistance.toFixed(1)} km`}
        </Text>
      </View>
      <View style={styles.scoreBox}>
        <Text
          style={[styles.leaderScore, expanded && styles.leaderScoreExpanded, { color: pointsColor(item.stats.totalScore, colors) }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.68}
          allowFontScaling={false}
        >
          {Math.round(item.stats.totalScore)}
        </Text>
        <Text style={[styles.scoreLabel, { color: colors.textMuted }]}>{t('points')}</Text>
      </View>
      {expanded && <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />}
    </TouchableOpacity>
  );
}

function Metric({ label, value, color, colors, large }: { label: string; value: string; color?: string; colors: any; large?: boolean }) {
  return (
    <View style={[styles.metric, large && styles.metricLarge, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
      <Text
        style={[styles.metricValue, large && styles.metricValueLarge, { color: color ?? colors.textPrimary }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        allowFontScaling={false}
      >
        {value}
      </Text>
      <Text style={[styles.metricLabel, { color: colors.textMuted }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function MiniBehavior({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.behaviorMetric}>
      <Text style={[styles.behaviorNumber, { color }]}>{value}</Text>
      <Text style={[styles.behaviorLabel, { color }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function TripRow({ session, language, colors, t }: { session: Session; language: string; colors: any; t: (key: string) => string }) {
  return (
    <View style={[styles.tripRow, { borderTopColor: colors.border }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.tripDate, { color: colors.textPrimary }]}>{tripDate(session.date, language)}</Text>
        <Text style={[styles.tripMeta, { color: colors.textMuted }]} numberOfLines={1}>
          {`${(session.distance ?? 0).toFixed(1)} km | ${session.speedingEvents ?? 0} ${t('overspeedingEvents')} | ${session.aggressiveEvents ?? 0} ${t('aggressiveEvents')}`}
        </Text>
      </View>
      <Text style={[styles.tripScore, { color: pointsColor(session.score ?? 0, colors) }]}>
        {`${(session.score ?? 0) >= 0 ? '+' : ''}${Math.round(session.score ?? 0)}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    minHeight: 58,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: Typography.xxl, fontWeight: '900' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: Spacing.lg, paddingBottom: 88, gap: Spacing.lg },
  rankPanel: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  rankTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  rankIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankTitle: { fontSize: Typography.lg, fontWeight: '900' },
  rankSub: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  rankNext: { fontSize: Typography.sm, fontWeight: '900' },
  rankTrack: {
    height: 8,
    borderRadius: 99,
    overflow: 'hidden',
  },
  rankFill: { height: '100%', borderRadius: 99 },
  badgeRail: { gap: Spacing.sm, paddingRight: Spacing.md },
  badgeChip: {
    width: 176,
    minHeight: 58,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badgeTitle: { fontSize: Typography.xs, fontWeight: '900' },
  badgeDetail: { fontSize: 10, fontWeight: '700', marginTop: 1 },
  panel: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.lg },
  recordsPanel: { minHeight: 300 },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
    gap: Spacing.md,
  },
  panelTitle: { fontSize: Typography.lg, fontWeight: '900' },
  panelSub: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  monthButton: {
    minHeight: 46,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  monthButtonLarge: { minHeight: 54, borderRadius: Radius.lg },
  monthButtonIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthButtonText: { flex: 1, fontSize: Typography.sm, fontWeight: '900' },
  topLeaderList: { gap: Spacing.sm },
  leaderLine: {
    minHeight: 66,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  leaderLineExpanded: { minHeight: 76, paddingVertical: Spacing.md },
  rankBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontSize: Typography.sm, fontWeight: '900' },
  leaderNameLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  leaderName: { flexShrink: 1, fontSize: Typography.sm, fontWeight: '900' },
  leaderNameExpanded: { fontSize: Typography.md },
  leaderMeta: { fontSize: 12, fontWeight: '800', marginTop: 3 },
  selfPill: { borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  selfPillText: { fontSize: 9, fontWeight: '900' },
  scoreBox: { alignItems: 'flex-end', width: 68, minWidth: 68 },
  leaderScore: { width: '100%', textAlign: 'right', fontSize: 22, fontWeight: '900', lineHeight: 26 },
  leaderScoreExpanded: { fontSize: 23, lineHeight: 27 },
  scoreLabel: { fontSize: 9, fontWeight: '800', marginTop: 1 },
  emptyText: { fontSize: Typography.sm, fontWeight: '800', paddingVertical: Spacing.lg },
  monthTitle: { fontSize: Typography.md, fontWeight: '900', marginBottom: Spacing.md },
  metricGrid: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  metric: {
    flex: 0.92,
    minHeight: 88,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: Spacing.sm,
    justifyContent: 'center',
  },
  metricLarge: { flex: 1.28 },
  metricValue: { fontSize: 23, fontWeight: '900', lineHeight: 28 },
  metricValueLarge: { fontSize: 23, lineHeight: 28 },
  metricLabel: { fontSize: 10, fontWeight: '800', marginTop: 5 },
  tripRow: {
    minHeight: 58,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  tripDate: { fontSize: Typography.sm, fontWeight: '900' },
  tripMeta: { fontSize: 11, fontWeight: '700', marginTop: 3 },
  tripScore: { minWidth: 44, textAlign: 'right', fontSize: Typography.md, fontWeight: '900' },
  monthBlock: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.lg },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'flex-end',
    padding: Spacing.lg,
  },
  pickerCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    maxHeight: '78%',
  },
  pickerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  pickerTitle: { fontSize: Typography.lg, fontWeight: '900' },
  monthOption: {
    minHeight: 62,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthOptionTitle: { fontSize: Typography.md, fontWeight: '900' },
  monthOptionSub: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.66)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  friendModal: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
    maxHeight: '88%',
  },
  friendModalTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  friendAvatar: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  friendAvatarImage: { width: 50, height: 50, borderRadius: 25 },
  friendAvatarText: { fontSize: Typography.lg, fontWeight: '900' },
  friendName: { fontSize: Typography.lg, fontWeight: '900' },
  friendId: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  friendPeriod: { fontSize: Typography.xs, fontWeight: '900', textTransform: 'uppercase' },
  friendRankStrip: {
    minHeight: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  friendRankText: { flex: 1, fontSize: Typography.sm, fontWeight: '900' },
  friendRankNo: { fontSize: Typography.md, fontWeight: '900' },
  friendBadgeRail: { flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap' },
  friendBadgeChip: {
    minHeight: 34,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  friendBadgeIcon: {
    width: 22,
    height: 22,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
  },
  friendBadgeText: { maxWidth: 92, fontSize: 10, fontWeight: '900' },
  friendHistoryBlock: {
    minHeight: 96,
    maxHeight: 190,
    flexShrink: 1,
  },
  friendHistoryTitle: { fontSize: Typography.sm, fontWeight: '900', marginBottom: Spacing.xs },
  friendHistoryScroll: {
    maxHeight: 164,
    flexShrink: 1,
  },
  friendHistoryEmpty: {
    minHeight: 72,
    justifyContent: 'center',
  },
  behaviorBox: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  behaviorMetric: { flex: 1, alignItems: 'center' },
  behaviorNumber: { fontSize: Typography.xl, fontWeight: '900' },
  behaviorLabel: { fontSize: 10, fontWeight: '800', marginTop: 3 },
  behaviorDivider: { width: 1, height: 34 },
  removeBtn: {
    minHeight: 46,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  removeBtnText: { fontSize: Typography.sm, fontWeight: '900' },
  friendCenterCard: {
    width: '100%',
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
    maxHeight: '84%',
  },
  friendCenterTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  friendCenterTitle: { fontSize: Typography.lg, fontWeight: '900' },
  friendCenterSub: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  friendAddBox: {
    minHeight: 50,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.md,
    paddingRight: 6,
    gap: Spacing.sm,
  },
  friendAddInput: { flex: 1, fontSize: Typography.sm, fontWeight: '800', minHeight: 44 },
  friendAddBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  friendCenterScroll: { maxHeight: 430 },
  friendRequestSection: {
    fontSize: Typography.sm,
    fontWeight: '900',
    marginTop: Spacing.md,
    marginBottom: Spacing.xs,
  },
  friendRequestEmpty: {
    fontSize: Typography.xs,
    fontWeight: '800',
    marginBottom: Spacing.sm,
  },
  requestRow: {
    minHeight: 62,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  requestAvatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  requestAvatarImage: { width: 38, height: 38, borderRadius: 19 },
  requestAvatarText: { fontSize: Typography.sm, fontWeight: '900' },
  requestName: { fontSize: Typography.sm, fontWeight: '900' },
  requestId: { fontSize: 10, fontWeight: '800', marginTop: 2 },
  requestActions: { flexDirection: 'row', gap: 6 },
  requestIconBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  requestCancelBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  infoCard: { width: '100%', borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.xl },
  infoTitle: { fontSize: Typography.lg, fontWeight: '900', marginBottom: Spacing.sm },
  infoText: { fontSize: Typography.sm, fontWeight: '700', lineHeight: 20 },
});
