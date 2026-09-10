// app/(tabs)/leaderboard.tsx
import { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  FlatList, ActivityIndicator, TextInput, Alert, Image,
  Modal, ScrollView, BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  DrivePeriodStats,
  FriendRequestHistoryItem,
  FriendRequestItem,
  getDrivePeriodStats,
  getFriendsLeaderboard,
  getFriendRequestHistory,
  getIncomingFriendRequests,
  getOutgoingFriendRequests,
  getProfile,
  rejectFriendRequest,
  removeFriend,
  sendFriendRequestByDriverID,
} from '../../services/firebase';
import { Spacing, Radius, Typography } from '../../constants/theme';

/*

// ─── Temporary local stubs for missing firebase exports ───────────────────────
// TODO: move getFriendsLeaderboard and addFriendByDriverID into services/firebase/index.ts

async function getFriendsLeaderboard(uid: string): Promise<LeaderEntry[]> {
  const userDoc = await firestore().collection('users').doc(uid).get();
  const friends: string[] = userDoc.data()?.friends ?? [];
   const allUids = [uid, ...friends];
  if (allUids.length === 0) return [];
  const entries: LeaderEntry[] = [];
  // Firestore 'in' supports max 10 items — chunk if needed
  const chunks: string[][] = [];
  for (let i = 0; i < allUids.length; i += 10) chunks.push(allUids.slice(i, i + 10));
  for (const chunk of chunks) {
    const snap = await firestore()
      .collection('users')
      .where(firestore.FieldPath.documentId(), 'in', chunk)
      .get();
    snap.forEach((doc) => {
      const d = doc.data();
      entries.push({
        uid: doc.id,
        name: d.name ?? 'Unknown',
        driverID: d.driverID ?? '',
        totalScore: d.totalScore ?? 0,
        totalTrips: d.totalTrips ?? 0,
        rank: 0,
      });
    });
  }
  entries.sort((a, b) => b.totalScore - a.totalScore);
  entries.forEach((e, i) => { e.rank = i + 1; });
  return entries;
}

async function addFriendByDriverID(uid: string, driverID: string): Promise<{ name: string }> {
  const snap = await firestore()
    .collection('users')
    .where('driverID', '==', driverID)
    .limit(1)
    .get();
  if (snap.empty) throw new Error('Driver ID not found');
  const friendDoc = snap.docs[0];
  const friendData = friendDoc.data();
  await firestore()
    .collection('users')
    .doc(uid)
    .update({ friends: firestore.FieldValue.arrayUnion(friendDoc.id) });
  return { name: friendData.name ?? 'Unknown' };
}
// ─────────────────────────────────────────────────────────────────────────────

*/
type Tab = 'global' | 'friends';
type RequestTab = 'add' | 'incoming' | 'sent' | 'history';
type StatsPeriod = 'week' | 'month';

interface LeaderEntry {
  rank: number;
  name: string;
  driverID: string;
  totalScore: number;
  totalTrips: number;
  uid?: string;
  photoURL?: string;
  hideGlobalProfile?: boolean;
  hideFriendProfile?: boolean;
  totalDistanceKm?: number;
  totalSpeedingEvents?: number;
  totalAggressiveEvents?: number;
  recentDriveHistory?: {
    id: string;
    date: string;
    score: number;
    distance: number;
    speedingEvents: number;
    aggressiveEvents: number;
  }[];
}

function requestToLeaderEntry(request: FriendRequestItem): LeaderEntry {
  return {
    rank: 0,
    uid: request.uid,
    name: request.name,
    driverID: request.driverID,
    photoURL: request.photoURL,
    hideGlobalProfile: request.hideGlobalProfile,
    hideFriendProfile: request.hideFriendProfile,
    totalScore: request.totalScore ?? 0,
    totalTrips: request.totalTrips ?? 0,
    totalDistanceKm: request.totalDistanceKm ?? 0,
    totalSpeedingEvents: request.totalSpeedingEvents ?? 0,
    totalAggressiveEvents: request.totalAggressiveEvents ?? 0,
    recentDriveHistory: request.recentDriveHistory ?? [],
  };
}

function RankBadge({ rank, colors }: { rank: number; colors: any }) {
  const color =
    rank === 1 ? '#FFD700' :
    rank === 2 ? '#C0C0C0' :
    rank === 3 ? '#CD7F32' : colors.textMuted;
  return (
    <View style={[rankStyles.badge, { borderColor: color }]}>
      <Text style={[rankStyles.text, { color }]}>{rank}</Text>
    </View>
  );
}
const rankStyles = StyleSheet.create({
  badge: {
    width: 36, height: 36, borderRadius: 18,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center',
  },
  text: { fontSize: Typography.md, fontWeight: '800' },
});

export default function LeaderboardScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const tab: Tab = 'friends';
  const [entries, setEntries] = useState<LeaderEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [friendID, setFriendID] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [requestHistory, setRequestHistory] = useState<FriendRequestHistoryItem[]>([]);
  const [requestHistoryLoading, setRequestHistoryLoading] = useState(false);
  const [showRequestCenter, setShowRequestCenter] = useState(false);
  const [requestTab, setRequestTab] = useState<RequestTab>('incoming');
  const [requestBusyUid, setRequestBusyUid] = useState<string | null>(null);
  const [removeQuery, setRemoveQuery] = useState('');
  const [removingUid, setRemovingUid] = useState<string | null>(null);
  const [cancelingUid, setCancelingUid] = useState<string | null>(null);
  const [editingFriends, setEditingFriends] = useState(false);
  const [selectedFriend, setSelectedFriend] = useState<LeaderEntry | null>(null);
  const [selectedProfileSource, setSelectedProfileSource] = useState<Tab>('friends');
  const [profilePeriod, setProfilePeriod] = useState<StatsPeriod>('month');
  const [profileStats, setProfileStats] = useState<DrivePeriodStats | null>(null);
  const [profileStatsLoading, setProfileStatsLoading] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedPhoto) {
        setSelectedPhoto(null);
        return true;
      }
      if (selectedFriend) {
        setSelectedFriend(null);
        return true;
      }
      if (showRequestCenter) {
        setShowRequestCenter(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [selectedFriend, selectedPhoto, showRequestCenter]);

  const fetchData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const data = await getFriendsLeaderboard(user.uid);
      setEntries(data as LeaderEntry[]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [user?.uid, (user?.friends ?? []).join('|')]);

  const profilePhotoByUid = useMemo(() => {
    const map = new Map<string, string>();
    if (user?.uid && user.photoURL) map.set(user.uid, user.photoURL);
    Object.entries(user?.friendRequestProfiles ?? {}).forEach(([uid, profile]) => {
      if (profile?.photoURL) map.set(uid, profile.photoURL);
    });
    [...entries, ...incomingRequests, ...outgoingRequests].forEach((item) => {
      if (item.uid && item.photoURL) map.set(item.uid, item.photoURL);
    });
    return map;
  }, [
    entries,
    incomingRequests,
    outgoingRequests,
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

  const localPendingProfiles = (ids: string[], direction: 'incoming' | 'outgoing'): FriendRequestItem[] => {
    const profiles = user?.friendRequestProfiles ?? {};
    const friends = new Set(user?.friends ?? []);
    const handled = user?.friendRequestDecisions ?? {};
    return ids.filter((uid) => !friends.has(uid) && !handled[uid]).map((uid) => {
      const profile = profiles[uid];
      if (!profile) return null;
      return {
        requestId: `${user?.uid ?? 'local'}_${uid}`,
        requesterUid: direction === 'incoming' ? uid : (user?.uid ?? ''),
        targetUid: direction === 'incoming' ? (user?.uid ?? '') : uid,
        direction,
        uid,
        name: profile.name,
        driverID: profile.driverID,
        photoURL: profile.photoURL ?? undefined,
      };
    }).filter(Boolean) as FriendRequestItem[];
  };

  useEffect(() => {
    let mounted = true;
    const handled = user?.friendRequestDecisions ?? {};
    const friends = new Set(user?.friends ?? []);
    const requestUids = (user?.incomingFriendRequests ?? []).filter((uid) => !friends.has(uid) && !handled[uid]);
    if (!user) {
      setIncomingRequests([]);
      return () => { mounted = false; };
    }
    getIncomingFriendRequests(user.uid)
      .then((requests) => {
        if (!mounted) return;
        setIncomingRequests(requests);
      })
      .catch(() => { if (mounted) setIncomingRequests(requestUids.length ? localPendingProfiles(requestUids, 'incoming') : []); });
    return () => { mounted = false; };
  }, [
    user?.uid,
    (user?.incomingFriendRequests ?? []).join('|'),
    (user?.friends ?? []).join('|'),
    Object.entries(user?.friendRequestDecisions ?? {}).map(([uid, value]) => `${uid}:${value}`).join('|'),
  ]);

  useEffect(() => {
    let mounted = true;
    const handled = user?.friendRequestDecisions ?? {};
    const friends = new Set(user?.friends ?? []);
    const requestUids = (user?.outgoingFriendRequests ?? []).filter((uid) => !friends.has(uid) && !handled[uid]);
    if (!user) {
      setOutgoingRequests([]);
      return () => { mounted = false; };
    }
    getOutgoingFriendRequests(user.uid)
      .then((requests) => {
        if (!mounted) return;
        setOutgoingRequests(requests);
      })
      .catch(() => { if (mounted) setOutgoingRequests(localPendingProfiles(requestUids, 'outgoing')); });
    return () => { mounted = false; };
  }, [
    user?.uid,
    (user?.outgoingFriendRequests ?? []).join('|'),
    (user?.friends ?? []).join('|'),
    Object.entries(user?.friendRequestDecisions ?? {}).map(([uid, value]) => `${uid}:${value}`).join('|'),
  ]);

  const refreshProfile = async () => {
    if (!user) return;
    const freshProfile = await getProfile(user.uid);
    if (freshProfile) setUser(freshProfile);
  };

  const loadRequestHistory = async () => {
    if (!user) return;
    setRequestHistoryLoading(true);
    try {
      setRequestHistory(await getFriendRequestHistory(user.uid));
    } finally {
      setRequestHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (showRequestCenter) loadRequestHistory();
  }, [showRequestCenter, user?.uid]);

  const handleAddFriend = async () => {
    if (!friendID.trim() || !user) return;
    setAddingFriend(true);
    try {
      const friend = await sendFriendRequestByDriverID(user.uid, friendID.trim().toUpperCase());
      await refreshProfile();
      if (friend.status === 'accepted') {
        Alert.alert(t('friendRequestAccepted'), `${friend.name} ${t('friendRequestAcceptedMsg')}`);
      } else if (friend.status === 'already-friends') {
        Alert.alert(t('alreadyFriends'), friend.name);
      } else {
        Alert.alert(t('friendRequestSent'), `${friend.name} ${t('friendRequestSentMsg')}`);
      }
      setFriendID('');
      setRequestTab('sent');
      if (showRequestCenter) loadRequestHistory();
      if (tab === 'friends') fetchData();
    } catch (e: any) {
      Alert.alert(t('notFound'), e.message ?? t('driverIDNotFound'));
    } finally {
      setAddingFriend(false);
    }
  };

  const handleFriendRequest = async (request: FriendRequestItem, accept: boolean) => {
    if (!user || requestBusyUid) return;
    setRequestBusyUid(request.uid);
    try {
      if (accept) {
        await acceptFriendRequest(user.uid, request.uid, request.requestId);
      } else {
        await rejectFriendRequest(user.uid, request.uid, request.requestId);
      }
      await refreshProfile();
      setIncomingRequests((prev) => prev.filter((item) => item.uid !== request.uid));
      if (showRequestCenter) loadRequestHistory();
      if (accept && tab === 'friends') fetchData();
    } catch {
      Alert.alert('Error', 'Could not update friend request. Try again.');
    } finally {
      setRequestBusyUid(null);
    }
  };

  const handleCancelRequest = async (request: FriendRequestItem) => {
    if (!user || cancelingUid) return;
    setCancelingUid(request.uid);
    try {
      await cancelFriendRequest(user.uid, request.uid, request.requestId);
      await refreshProfile();
      setOutgoingRequests((prev) => prev.filter((item) => item.uid !== request.uid));
      if (showRequestCenter) loadRequestHistory();
    } catch (e: any) {
      Alert.alert('Error', e.message ?? 'Could not cancel request.');
    } finally {
      setCancelingUid(null);
    }
  };

  const handleRemoveFriend = (entry: LeaderEntry) => {
    if (!user || !entry.uid || entry.uid === user.uid) return;
    Alert.alert(t('removeFriend'), t('removeFriendConfirm', { name: entry.name }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('removeFriend'),
        style: 'destructive',
        onPress: async () => {
          if (!entry.uid) return;
          setRemovingUid(entry.uid);
          try {
            await removeFriend(user.uid, entry.uid);
            await refreshProfile();
            setEntries((prev) => prev.filter((item) => item.uid !== entry.uid));
            Alert.alert(t('friendRemoved'), entry.name);
          } catch (e: any) {
            Alert.alert('Error', e.message ?? 'Could not remove friend.');
          } finally {
            setRemovingUid(null);
          }
        },
      },
    ]);
  };

  const myRank = entries.findIndex((e) => e.uid === user?.uid);
  const visibleEntries = tab === 'friends' && removeQuery.trim()
    ? entries.filter((entry) =>
        entry.uid === user?.uid ||
        entry.name.toLowerCase().includes(removeQuery.trim().toLowerCase()) ||
        entry.driverID.toLowerCase().includes(removeQuery.trim().toLowerCase()))
    : entries;
  const renderedEntries = visibleEntries.map(withCachedPhoto);
  const openProfile = (entry: LeaderEntry, source: Tab) => {
    setSelectedProfileSource(source);
    setProfilePeriod('month');
    setProfileStats(null);
    setSelectedFriend(withCachedPhoto(entry));
  };
  const selectedProfileHidden = !!selectedFriend && (
    (selectedProfileSource === 'global' && !!selectedFriend.hideGlobalProfile) ||
    (selectedProfileSource === 'friends' && !!selectedFriend.hideFriendProfile)
  );
  const requestCount = incomingRequests.length + outgoingRequests.length;
  const baseStats = {
    totalTrips: selectedFriend?.totalTrips ?? 0,
    totalScore: selectedFriend?.totalScore ?? 0,
    totalDistanceKm: selectedFriend?.totalDistanceKm ?? 0,
    totalSpeedingEvents: selectedFriend?.totalSpeedingEvents ?? 0,
    totalAggressiveEvents: selectedFriend?.totalAggressiveEvents ?? 0,
    recentDriveHistory: selectedFriend?.recentDriveHistory ?? [],
  };
  const visibleStats = profileStats ? {
    totalTrips: Math.max(profileStats.totalTrips, baseStats.totalTrips),
    totalScore: profileStats.totalTrips > 0 ? profileStats.totalScore : baseStats.totalScore,
    totalDistanceKm: Math.max(profileStats.totalDistanceKm, baseStats.totalDistanceKm),
    totalSpeedingEvents: Math.max(profileStats.totalSpeedingEvents, baseStats.totalSpeedingEvents),
    totalAggressiveEvents: Math.max(profileStats.totalAggressiveEvents, baseStats.totalAggressiveEvents),
    recentDriveHistory: profileStats.recentDriveHistory.length
      ? profileStats.recentDriveHistory
      : baseStats.recentDriveHistory,
  } : baseStats;
  const requestTabs = [
    { key: 'add' as const, label: t('addFriend'), count: 0 },
    { key: 'incoming' as const, label: t('incomingRequests'), count: incomingRequests.length },
    { key: 'sent' as const, label: t('sentRequests'), count: outgoingRequests.length },
    { key: 'history' as const, label: t('history'), count: requestHistory.length },
  ];

  useEffect(() => {
    let mounted = true;
    if (!selectedFriend?.uid || selectedProfileHidden) {
      setProfileStats(null);
      return () => { mounted = false; };
    }
    setProfileStatsLoading(true);
    getDrivePeriodStats(selectedFriend.uid, profilePeriod === 'week' ? 7 : 30)
      .then((stats) => { if (mounted) setProfileStats(stats); })
      .catch(() => { if (mounted) setProfileStats(null); })
      .finally(() => { if (mounted) setProfileStatsLoading(false); });
    return () => { mounted = false; };
  }, [selectedFriend?.uid, selectedProfileHidden, profilePeriod]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('leaderboard')}</Text>
        <View style={styles.headerActions}>
          {tab === 'friends' && entries.length > 1 && (
            <TouchableOpacity
              style={[styles.headerIconBtn, { borderColor: colors.border }]}
              onPress={() => setEditingFriends((v) => !v)}
            >
              <Ionicons name={editingFriends ? 'checkmark' : 'create-outline'} size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.headerIconBtn, { borderColor: colors.border }]}
            onPress={() => {
              setRequestTab(incomingRequests.length ? 'incoming' : 'add');
              setShowRequestCenter(true);
            }}
          >
            <Ionicons name="person-add" size={18} color={colors.primary} />
            {requestCount > 0 && (
              <View style={[styles.headerBadge, { backgroundColor: colors.danger }]}>
                <Text style={[styles.headerBadgeText, { color: colors.textOnPrimary }]}>
                  {requestCount > 9 ? '9+' : requestCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {tab === 'friends' && editingFriends && entries.length > 1 && (
        <View style={[styles.removeSearchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="search" size={17} color={colors.textMuted} />
          <TextInput
            style={[styles.removeSearchInput, { color: colors.textPrimary }]}
            placeholder={t('searchFriend')}
            placeholderTextColor={colors.textMuted}
            value={removeQuery}
            onChangeText={setRemoveQuery}
          />
        </View>
      )}

      {/* My rank highlight */}
      {myRank >= 0 && (
        <View style={[styles.myRankBanner, {
          backgroundColor: colors.primary + '15',
          borderColor: colors.primary + '40',
        }]}>
          <Ionicons name="person-circle" size={18} color={colors.primary} />
          <Text style={[styles.myRankText, { color: colors.primary }]}>
            {t('youAreRanked', { rank: myRank + 1, score: user?.totalScore ?? 0 })}
          </Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : renderedEntries.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="people-outline" size={48} color={colors.textMuted} />
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {tab === 'friends' && removeQuery.trim() ? t('noMatchingFriends') : tab === 'friends' ? t('noFriendsYet') : t('noDataYet')}
          </Text>
        </View>
      ) : (
        <FlatList
          data={renderedEntries}
          keyExtractor={(e, i) => e.uid ?? i.toString()}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const isMe = item.uid === user?.uid;
            const rankColor =
              item.rank === 1 ? '#F59E0B' :
              item.rank === 2 ? '#64748B' :
              item.rank === 3 ? '#B45309' : colors.textMuted;
            return (
              <TouchableOpacity
                activeOpacity={0.84}
                onPress={() => {
                  if (!isMe && !editingFriends) openProfile(item, tab);
                }}
                style={[
                styles.row,
                { backgroundColor: colors.surface, borderColor: colors.border },
                isMe && { borderColor: colors.primary + '60', backgroundColor: colors.primary + '08' },
              ]}>
                <View style={[styles.rankPill, {
                  backgroundColor: item.rank <= 3 ? rankColor + '18' : colors.background,
                  borderColor: item.rank <= 3 ? rankColor + '55' : colors.border,
                }]}>
                  <Text style={[styles.rankPillText, { color: rankColor }]}>
                    #{item.rank}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: Spacing.sm }}>
                  <Text style={[
                    styles.entryName,
                    { color: colors.textPrimary },
                    isMe && { color: colors.primary },
                  ]}>
                    {/* ✅ FIX: was {item.name}{isMe ? ` (${t('you')})` : ''} — template literal is safe */}
                    {`${item.name}${isMe ? ` (${t('you')})` : ''}`}
                  </Text>
                  {/* ✅ FIX: was {item.driverID}{' | '}{item.totalTrips}{' '}{t('trips')} — adjacent text nodes crash RN */}
                  <Text style={[styles.entryID, { color: colors.textMuted }]}>
                    {`${item.driverID} | ${item.totalTrips} ${t('trips')}`}
                  </Text>
                </View>
                <View style={styles.scoreChip}>
                  <Text style={[styles.scoreChipText, { color: colors.primary }]}>{item.totalScore}</Text>
                  <Text style={[styles.scoreChipLabel, { color: colors.textMuted }]}>{t('points')}</Text>
                </View>
                {tab === 'friends' && editingFriends && !isMe && item.uid && (
                  <TouchableOpacity
                    style={[styles.removeFriendBtn, { borderColor: colors.dangerLight }]}
                    onPress={() => handleRemoveFriend(item)}
                    disabled={removingUid === item.uid}
                  >
                    {removingUid === item.uid ? (
                      <ActivityIndicator size="small" color={colors.danger} />
                    ) : (
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    )}
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          }}
        />
      )}
      <Modal visible={showRequestCenter} transparent animationType="slide">
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowRequestCenter(false)}>
          <TouchableOpacity
            activeOpacity={1}
            style={[styles.requestCenterModal, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
          >
            <View style={styles.requestCenterTop}>
              <Text style={[styles.profileName, { color: colors.textPrimary }]}>{t('friendCenter')}</Text>
              <TouchableOpacity onPress={() => setShowRequestCenter(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.requestTabBar}>
              {requestTabs.map((item) => {
                const active = requestTab === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[styles.requestTab, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary + '14' : colors.background }]}
                    onPress={() => setRequestTab(item.key)}
                  >
                    <Text style={[styles.requestTabText, { color: active ? colors.primary : colors.textSecondary }]}>
                      {item.count ? `${item.label} ${item.count}` : item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {requestTab === 'add' && (
              <View style={[styles.addFriendBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <Text style={[styles.addFriendLabel, { color: colors.textSecondary }]}>{t('enterDriverID')}</Text>
                <View style={styles.addFriendRow}>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.surface, color: colors.textPrimary, borderColor: colors.border }]}
                    placeholder="ZD-XXXXXX"
                    placeholderTextColor={colors.textMuted}
                    value={friendID}
                    onChangeText={setFriendID}
                    autoCapitalize="characters"
                  />
                  <TouchableOpacity
                    style={[styles.addBtn, { backgroundColor: colors.primary }, addingFriend && { opacity: 0.5 }]}
                    onPress={handleAddFriend}
                    disabled={addingFriend}
                  >
                    {addingFriend
                      ? <ActivityIndicator size="small" color={colors.textOnPrimary} />
                      : <Text style={[styles.addBtnText, { color: colors.textOnPrimary }]}>{t('add')}</Text>
                    }
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {requestTab === 'incoming' && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.requestList}>
                {incomingRequests.length === 0 ? (
                  <Text style={[styles.requestEmpty, { color: colors.textMuted }]}>{t('noIncomingRequests')}</Text>
                ) : incomingRequests.map((rawRequest) => {
                  const request = withCachedRequestPhoto(rawRequest);
                  const busy = requestBusyUid === request.uid;
                  return (
                    <TouchableOpacity
                      key={request.uid}
                      activeOpacity={0.86}
                      style={[styles.requestRowCard, { backgroundColor: colors.background, borderColor: colors.border }]}
                      onPress={() => { setShowRequestCenter(false); openProfile(requestToLeaderEntry(request), 'friends'); }}
                    >
                      <TouchableOpacity
                        style={[styles.requestAvatar, { backgroundColor: colors.primary + '22' }]}
                        onPress={() => request.photoURL && setSelectedPhoto(request.photoURL)}
                        activeOpacity={request.photoURL ? 0.8 : 1}
                      >
                        {request.photoURL ? (
                          <Image source={{ uri: request.photoURL }} style={styles.requestAvatarImage} />
                        ) : (
                          <Text style={[styles.requestAvatarText, { color: colors.primary }]}>
                            {(request.name?.[0] ?? '?').toUpperCase()}
                          </Text>
                        )}
                      </TouchableOpacity>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.requestName, { color: colors.textPrimary }]} numberOfLines={1}>{request.name}</Text>
                        <Text style={[styles.requestMeta, { color: colors.textMuted }]} numberOfLines={1}>{request.driverID}</Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.requestAction, { backgroundColor: colors.primary }, busy && { opacity: 0.5 }]}
                        disabled={busy}
                        onPress={() => handleFriendRequest(request, true)}
                      >
                        <Text style={[styles.requestActionText, { color: colors.textOnPrimary }]}>{t('accept')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.requestActionGhost, { borderColor: colors.border }, busy && { opacity: 0.5 }]}
                        disabled={busy}
                        onPress={() => handleFriendRequest(request, false)}
                      >
                        <Text style={[styles.requestActionGhostText, { color: colors.textSecondary }]}>{t('decline')}</Text>
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {requestTab === 'sent' && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.requestList}>
                {outgoingRequests.length === 0 ? (
                  <Text style={[styles.requestEmpty, { color: colors.textMuted }]}>{t('noSentRequests')}</Text>
                ) : outgoingRequests.map((rawRequest) => {
                  const request = withCachedRequestPhoto(rawRequest);
                  return (
                  <TouchableOpacity
                    key={request.requestId}
                    activeOpacity={0.86}
                    style={[styles.requestRowCard, { backgroundColor: colors.background, borderColor: colors.border }]}
                    onPress={() => { setShowRequestCenter(false); openProfile(requestToLeaderEntry(request), 'friends'); }}
                  >
                    <TouchableOpacity
                      style={[styles.requestAvatar, { backgroundColor: colors.warningLight }]}
                      onPress={() => request.photoURL && setSelectedPhoto(request.photoURL)}
                      activeOpacity={request.photoURL ? 0.8 : 1}
                    >
                      {request.photoURL ? (
                        <Image source={{ uri: request.photoURL }} style={styles.requestAvatarImage} />
                      ) : (
                        <Text style={[styles.requestAvatarText, { color: colors.warning }]}>
                          {(request.name?.[0] ?? '?').toUpperCase()}
                        </Text>
                      )}
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.requestName, { color: colors.textPrimary }]} numberOfLines={1}>{request.name}</Text>
                      <Text style={[styles.requestMeta, { color: colors.textMuted }]} numberOfLines={1}>
                        {`${request.driverID} | ${t('pending')}`}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.cancelPendingBtn, { backgroundColor: colors.surface }]}
                      onPress={() => handleCancelRequest(request)}
                      disabled={cancelingUid === request.uid}
                    >
                      {cancelingUid === request.uid ? (
                        <ActivityIndicator size="small" color={colors.warning} />
                      ) : (
                        <Ionicons name="close" size={16} color={colors.warning} />
                      )}
                    </TouchableOpacity>
                  </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {requestTab === 'history' && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.requestList}>
                {requestHistoryLoading ? (
                  <ActivityIndicator color={colors.primary} />
                ) : requestHistory.length === 0 ? (
                  <Text style={[styles.requestEmpty, { color: colors.textMuted }]}>{t('noRequestHistory')}</Text>
                ) : requestHistory.map((item) => (
                  <View key={item.requestId} style={[styles.requestRowCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    <TouchableOpacity
                      style={[styles.requestAvatar, { backgroundColor: colors.textMuted + '22' }]}
                      onPress={() => item.photoURL && setSelectedPhoto(item.photoURL)}
                      activeOpacity={item.photoURL ? 0.8 : 1}
                    >
                      {item.photoURL ? (
                        <Image source={{ uri: item.photoURL }} style={styles.requestAvatarImage} />
                      ) : (
                        <Text style={[styles.requestAvatarText, { color: colors.textSecondary }]}>
                          {(item.name?.[0] ?? '?').toUpperCase()}
                        </Text>
                      )}
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.requestName, { color: colors.textPrimary }]} numberOfLines={1}>{item.name}</Text>
                      <Text style={[styles.requestMeta, { color: colors.textMuted }]} numberOfLines={1}>
                        {`${item.direction === 'incoming' ? t('incoming') : t('sent')} | ${item.status}`}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
      <Modal visible={!!selectedFriend} transparent animationType="fade">
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelectedFriend(null)}>
          <TouchableOpacity
            activeOpacity={1}
            style={[styles.profileModal, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
          >
            {selectedFriend && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.profileModalScroll}>
                <View style={styles.profileModalTop}>
                  <TouchableOpacity
                    style={[styles.profileAvatar, { backgroundColor: colors.primary + '22' }]}
                    activeOpacity={selectedFriend.photoURL ? 0.82 : 1}
                    onPress={() => selectedFriend.photoURL && setSelectedPhoto(selectedFriend.photoURL)}
                  >
                    {selectedFriend.photoURL ? (
                      <Image source={{ uri: selectedFriend.photoURL }} style={styles.profileAvatarImage} />
                    ) : (
                      <Text style={[styles.profileAvatarText, { color: colors.primary }]}>
                        {(selectedFriend.name?.[0] ?? '?').toUpperCase()}
                      </Text>
                    )}
                  </TouchableOpacity>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.profileName, { color: colors.textPrimary }]} numberOfLines={1}>
                      {selectedFriend.name}
                    </Text>
                    <Text style={[styles.profileId, { color: colors.textMuted }]} selectable>
                      {selectedFriend.driverID}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedFriend(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                {selectedProfileHidden ? (
                  <View style={[styles.privateProfileBox, { borderColor: colors.border }]}>
                    <Ionicons name="lock-closed" size={20} color={colors.textMuted} />
                    <Text style={[styles.privateProfileText, { color: colors.textSecondary }]}>
                      {t('profileHidden')}
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={[styles.periodToggle, { backgroundColor: colors.background, borderColor: colors.border }]}>
                      {(['week', 'month'] as StatsPeriod[]).map((period) => {
                        const active = profilePeriod === period;
                        return (
                          <TouchableOpacity
                            key={period}
                            style={[styles.periodBtn, active && { backgroundColor: colors.primary }]}
                            onPress={() => setProfilePeriod(period)}
                          >
                            <Text style={[styles.periodBtnText, { color: active ? colors.textOnPrimary : colors.textSecondary }]}>
                              {period === 'week' ? t('thisWeek') : t('thisMonth')}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {profileStatsLoading && <ActivityIndicator color={colors.primary} size="small" />}
                    <View style={styles.profileStatsGrid}>
                      <View style={[styles.profileStatBox, { backgroundColor: colors.background }]}>
                        <Text style={[styles.profileStatValue, { color: colors.primary }]}>{visibleStats.totalScore}</Text>
                        <Text style={[styles.profileStatLabel, { color: colors.textMuted }]}>{t('points')}</Text>
                      </View>
                      <View style={[styles.profileStatBox, { backgroundColor: colors.background }]}>
                        <Text style={[styles.profileStatValue, { color: colors.textPrimary }]}>{visibleStats.totalTrips}</Text>
                        <Text style={[styles.profileStatLabel, { color: colors.textMuted }]}>{t('trips')}</Text>
                      </View>
                      <View style={[styles.profileStatBox, { backgroundColor: colors.background }]}>
                        <Text style={[styles.profileStatValue, { color: colors.textPrimary }]}>
                          {Math.round(visibleStats.totalDistanceKm ?? 0)}
                        </Text>
                        <Text style={[styles.profileStatLabel, { color: colors.textMuted }]}>km</Text>
                      </View>
                    </View>
                    <View style={[styles.behaviorBox, { borderColor: colors.border }]}>
                      <View style={styles.behaviorMetric}>
                        <Text style={[styles.behaviorNumber, { color: colors.danger }]}>
                          {visibleStats.totalSpeedingEvents ?? 0}
                        </Text>
                        <Text style={[styles.behaviorLabel, { color: colors.textMuted }]}>{t('overspeedingEvents')}</Text>
                      </View>
                      <View style={[styles.behaviorDivider, { backgroundColor: colors.border }]} />
                      <View style={styles.behaviorMetric}>
                        <Text style={[styles.behaviorNumber, { color: colors.warning }]}>
                          {visibleStats.totalAggressiveEvents ?? 0}
                        </Text>
                        <Text style={[styles.behaviorLabel, { color: colors.textMuted }]}>{t('aggressiveEvents')}</Text>
                      </View>
                    </View>
                    <Text style={[styles.historyTitle, { color: colors.textPrimary }]}>{t('drivingRecords')}</Text>
                    {(visibleStats.recentDriveHistory ?? []).slice(0, 6).length === 0 ? (
                      <Text style={[styles.historyEmpty, { color: colors.textMuted }]}>{t('noDataYet')}</Text>
                    ) : (
                      (visibleStats.recentDriveHistory ?? []).slice(0, 6).map((item) => (
                        <View key={item.id} style={[styles.historyRow, { borderColor: colors.border }]}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.historyDate, { color: colors.textPrimary }]}>
                              {new Date(item.date).toLocaleDateString()}
                            </Text>
                            <Text style={[styles.historyMeta, { color: colors.textMuted }]}>
                              {`${(item.distance ?? 0).toFixed(1)} km | ${item.speedingEvents ?? 0} ${t('overspeedingEvents')} | ${item.aggressiveEvents ?? 0} ${t('aggressiveEvents')}`}
                            </Text>
                          </View>
                          <Text style={[styles.historyScore, { color: (item.score ?? 0) >= 0 ? colors.primary : colors.danger }]}>
                            {`${(item.score ?? 0) >= 0 ? '+' : ''}${item.score ?? 0}`}
                          </Text>
                        </View>
                      ))
                    )}
                  </>
                )}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
      <Modal visible={!!selectedPhoto} transparent animationType="fade">
        <TouchableOpacity style={styles.photoOverlay} activeOpacity={1} onPress={() => setSelectedPhoto(null)}>
          {selectedPhoto && <Image source={{ uri: selectedPhoto }} style={styles.fullPhoto} resizeMode="contain" />}
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  emptyText: { fontSize: Typography.md, textAlign: 'center', paddingHorizontal: Spacing.xl },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.md,
  },
  title: { fontSize: Typography.xxl, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  headerBadgeText: { fontSize: 9, fontWeight: '900' },
  addFriendBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  addFriendText: { fontWeight: '600', fontSize: Typography.sm },

  addFriendBox: {
    marginHorizontal: Spacing.lg, marginBottom: Spacing.md,
    borderRadius: Radius.lg, padding: Spacing.lg,
    borderWidth: 1, gap: Spacing.sm,
  },
  addFriendLabel: { fontSize: Typography.sm },
  addFriendRow: { flexDirection: 'row', gap: Spacing.sm },
  input: {
    flex: 1, borderRadius: Radius.md,
    padding: Spacing.md, fontSize: Typography.md,
    borderWidth: 1,
  },
  addBtn: {
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg, alignItems: 'center', justifyContent: 'center',
  },
  addBtnText: { fontWeight: '700' },
  requestsBox: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
  },
  requestCenterModal: {
    width: '100%',
    maxHeight: '82%',
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  requestCenterTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  requestTabBar: { gap: Spacing.sm, paddingVertical: 2 },
  requestTab: {
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  requestTabText: { fontSize: Typography.xs, fontWeight: '900' },
  requestList: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  requestRowCard: {
    minHeight: 56,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  requestsHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs },
  requestsTitle: { fontSize: Typography.sm, fontWeight: '900' },
  requestCountBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
    marginLeft: 'auto',
  },
  requestCountText: { fontSize: Typography.xs, fontWeight: '900' },
  requestEmpty: { fontSize: Typography.sm, fontWeight: '700', paddingTop: 4 },
  requestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    marginTop: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  requestAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  requestAvatarText: { fontSize: Typography.sm, fontWeight: '900' },
  requestName: { fontSize: Typography.sm, fontWeight: '800' },
  requestMeta: { fontSize: Typography.xs, marginTop: 1 },
  requestAction: { borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 7 },
  requestActionText: { fontSize: Typography.xs, fontWeight: '900' },
  requestActionGhost: { borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 6 },
  requestActionGhostText: { fontSize: Typography.xs, fontWeight: '800' },
  requestAvatarImage: { width: 34, height: 34, borderRadius: 17 },
  sentRequestsBlock: { marginTop: Spacing.md, gap: Spacing.sm },
  pendingCard: {
    minHeight: 50,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
  },
  pendingWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  pendingChip: {
    maxWidth: '100%',
    minHeight: 34,
    borderRadius: Radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
  },
  pendingText: { flex: 1, fontSize: Typography.xs, fontWeight: '800' },
  cancelPendingBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  tabs: {
    flexDirection: 'row', marginHorizontal: Spacing.lg,
    borderRadius: Radius.md, padding: 4, marginBottom: Spacing.md,
    borderWidth: 1,
  },
  tab: { flex: 1, paddingVertical: Spacing.sm, alignItems: 'center', borderRadius: Radius.sm - 2 },
  tabText: { fontSize: Typography.sm, fontWeight: '600' },
  removeSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  removeSearchInput: { flex: 1, paddingVertical: 10, fontSize: Typography.sm },

  myRankBanner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    marginHorizontal: Spacing.lg, marginBottom: Spacing.sm,
    borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1,
  },
  myRankText: { fontSize: Typography.sm, fontWeight: '600' },

  list: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: 40 },
  row: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1,
  },
  rankPill: {
    minWidth: 48,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
  },
  rankPillText: { fontSize: Typography.md, fontWeight: '900' },
  entryAvatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginLeft: Spacing.sm, overflow: 'hidden' },
  entryAvatarImage: { width: 38, height: 38, borderRadius: 19 },
  entryAvatarText: { fontSize: Typography.sm, fontWeight: '900' },
  entryName: { fontSize: Typography.md, fontWeight: '700' },
  entryID: { fontSize: Typography.xs, marginTop: 2 },
  scoreChip: { alignItems: 'center' },
  scoreChipText: { fontSize: Typography.xl, fontWeight: '900' },
  scoreChipLabel: { fontSize: 10 },
  removeFriendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: Spacing.sm,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  profileModal: {
    width: '100%',
    maxHeight: '86%',
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  profileModalScroll: { gap: Spacing.md },
  profileModalTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  profileAvatar: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  profileAvatarImage: { width: 54, height: 54, borderRadius: 27 },
  profileAvatarText: { fontSize: Typography.lg, fontWeight: '900' },
  photoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  fullPhoto: { width: '100%', height: '72%', borderRadius: Radius.md },
  profileName: { fontSize: Typography.lg, fontWeight: '900' },
  profileId: { fontSize: Typography.sm, fontWeight: '800', marginTop: 2 },
  profileStatsGrid: { flexDirection: 'row', gap: Spacing.sm },
  periodToggle: {
    borderWidth: 1,
    borderRadius: Radius.full,
    flexDirection: 'row',
    padding: 4,
    gap: 4,
  },
  periodBtn: {
    flex: 1,
    borderRadius: Radius.full,
    alignItems: 'center',
    paddingVertical: 8,
  },
  periodBtnText: { fontSize: Typography.xs, fontWeight: '900' },
  profileStatBox: { flex: 1, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  profileStatValue: { fontSize: Typography.xl, fontWeight: '900' },
  profileStatLabel: { fontSize: Typography.xs, fontWeight: '800', marginTop: 2 },
  behaviorBox: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, flexDirection: 'row', alignItems: 'center' },
  behaviorMetric: { flex: 1, alignItems: 'center' },
  behaviorNumber: { fontSize: Typography.xl, fontWeight: '900' },
  behaviorLabel: { fontSize: 10, fontWeight: '800', textAlign: 'center', marginTop: 2 },
  behaviorDivider: { width: 1, height: 44, marginHorizontal: Spacing.sm },
  historyTitle: { fontSize: Typography.md, fontWeight: '900', marginTop: 2 },
  historyEmpty: { fontSize: Typography.sm, fontWeight: '700', textAlign: 'center', paddingVertical: Spacing.sm },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    gap: Spacing.sm,
  },
  historyDate: { fontSize: Typography.sm, fontWeight: '900' },
  historyMeta: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  historyScore: { fontSize: Typography.md, fontWeight: '900' },
  privateProfileBox: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center', gap: Spacing.sm },
  privateProfileText: { fontSize: Typography.sm, fontWeight: '800', textAlign: 'center' },
});
