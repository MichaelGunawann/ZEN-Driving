// app/(tabs)/leaderboard.tsx
import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  FlatList, ActivityIndicator, TextInput, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import {
  getLeaderboard, getFriendsLeaderboard,
  addFriendByDriverID,
} from '../../services/firebase';
import { Spacing, Radius, Typography } from '../../constants/theme';

type Tab = 'global' | 'friends';

interface LeaderEntry {
  rank: number;
  name: string;
  driverID: string;
  totalScore: number;
  totalTrips: number;
  uid?: string;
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
  const [tab, setTab] = useState<Tab>('global');
  const [entries, setEntries] = useState<LeaderEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [friendID, setFriendID] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);
  const [showAddFriend, setShowAddFriend] = useState(false);

  const fetchData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const data = tab === 'global'
        ? await getLeaderboard(50)
        : await getFriendsLeaderboard(user.uid);
      setEntries(data as LeaderEntry[]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [tab]);

  const handleAddFriend = async () => {
    if (!friendID.trim() || !user) return;
    setAddingFriend(true);
    try {
      const friend = await addFriendByDriverID(user.uid, friendID.trim().toUpperCase());
      Alert.alert(t('friendAdded'), `${friend.name} ${t('friendAddedMsg')}`);
      setFriendID('');
      setShowAddFriend(false);
      if (tab === 'friends') fetchData();
    } catch (e: any) {
      Alert.alert(t('notFound'), e.message ?? t('driverIDNotFound'));
    } finally {
      setAddingFriend(false);
    }
  };

  const myRank = entries.findIndex((e) => e.uid === user?.uid);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('leaderboard')}</Text>
        <TouchableOpacity
          style={styles.addFriendBtn}
          onPress={() => setShowAddFriend((v) => !v)}
        >
          <Ionicons name="person-add" size={18} color={colors.primary} />
          <Text style={[styles.addFriendText, { color: colors.primary }]}>{t('addFriend')}</Text>
        </TouchableOpacity>
      </View>

      {/* ✅ Add friend input — each element on its own line, no stray whitespace */}
      {showAddFriend && (
        <View style={[styles.addFriendBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.addFriendLabel, { color: colors.textSecondary }]}>
            {t('enterDriverID')}
          </Text>
          <View style={styles.addFriendRow}>
            <TextInput
              style={[styles.input, {
                backgroundColor: colors.background,
                color: colors.textPrimary,
                borderColor: colors.border,
              }]}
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

      {/* Tabs */}
      <View style={[styles.tabs, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {(['global', 'friends'] as Tab[]).map((tabKey) => (
          <TouchableOpacity
            key={tabKey}
            style={[styles.tab, tab === tabKey && { backgroundColor: colors.primary }]}
            onPress={() => setTab(tabKey)}
          >
            <Text style={[
              styles.tabText,
              { color: tab === tabKey ? colors.textOnPrimary : colors.textMuted },
            ]}>
              {tabKey === 'global' ? t('global') : t('friends')}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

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
      ) : entries.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="people-outline" size={48} color={colors.textMuted} />
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {tab === 'friends' ? t('noFriendsYet') : t('noDataYet')}
          </Text>
        </View>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(e, i) => e.uid ?? i.toString()}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const isMe = item.uid === user?.uid;
            return (
              <View style={[
                styles.row,
                { backgroundColor: colors.surface, borderColor: colors.border },
                isMe && { borderColor: colors.primary + '60', backgroundColor: colors.primary + '08' },
              ]}>
                <RankBadge rank={item.rank} colors={colors} />
                <View style={{ flex: 1, marginLeft: Spacing.md }}>
                  <Text style={[
                    styles.entryName,
                    { color: colors.textPrimary },
                    isMe && { color: colors.primary },
                  ]}>
                    {item.name}{isMe ? ` (${t('you')})` : ''}
                  </Text>
                  <Text style={[styles.entryID, { color: colors.textMuted }]}>
                    {item.driverID}
                    {' · '}
                    {item.totalTrips}
                    {' '}
                    {t('trips')}
                  </Text>
                </View>
                <View style={styles.scoreChip}>
                  <Text style={[styles.scoreChipText, { color: colors.primary }]}>{item.totalScore}</Text>
                  <Text style={[styles.scoreChipLabel, { color: colors.textMuted }]}>{t('points')}</Text>
                </View>
              </View>
            );
          }}
        />
      )}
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

  tabs: {
    flexDirection: 'row', marginHorizontal: Spacing.lg,
    borderRadius: Radius.md, padding: 4, marginBottom: Spacing.md,
    borderWidth: 1,
  },
  tab: { flex: 1, paddingVertical: Spacing.sm, alignItems: 'center', borderRadius: Radius.sm - 2 },
  tabText: { fontSize: Typography.sm, fontWeight: '600' },

  myRankBanner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    marginHorizontal: Spacing.lg, marginBottom: Spacing.sm,
    borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1,
  },
  myRankText: { fontSize: Typography.sm, fontWeight: '600' },

  list: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: 40 },
  row: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: Radius.lg, padding: Spacing.lg, borderWidth: 1,
  },
  entryName: { fontSize: Typography.md, fontWeight: '700' },
  entryID: { fontSize: Typography.xs, marginTop: 2 },
  scoreChip: { alignItems: 'center' },
  scoreChipText: { fontSize: Typography.xl, fontWeight: '900' },
  scoreChipLabel: { fontSize: 10 },
});