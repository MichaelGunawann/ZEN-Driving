import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Modal,
  NativeModules,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import i18n from '../constants/i18n';
import { useStore } from '../hooks/useStore';
import { useTheme } from '../context/ThemeContext';
import { updateProfile } from '../services/firebase';
import { getAchievementBadges } from '../services/achievements';
import { seedDemoData } from '../services/demoData';
import { Radius, Spacing, Typography } from '../constants/theme';

const ZenDnd = NativeModules.ZenDnd as {
  pickProfileImage?: () => Promise<string | null>;
  takeProfilePhoto?: () => Promise<string | null>;
};

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { colors, isDark, toggleTheme } = useTheme();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const emergencyContacts = useStore((s) => s.emergencyContacts);
  const language = useStore((s) => s.language);
  const setLanguage = useStore((s) => s.setLanguage);
  const [name, setName] = useState(user?.name ?? '');
  const [photoURL, setPhotoURL] = useState(user?.photoURL ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [showBadgeSettings, setShowBadgeSettings] = useState(false);

  useEffect(() => {
    setName(user?.name ?? '');
    setPhotoURL(user?.photoURL ?? '');
  }, [user?.uid, user?.name, user?.photoURL]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showBadgeSettings) {
        setShowBadgeSettings(false);
        return true;
      }
      if (selectedPhoto) {
        setSelectedPhoto(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [selectedPhoto, showBadgeSettings]);

  const toggleLanguage = () => {
    const next = language === 'en' ? 'id' : 'en';
    setLanguage(next);
    i18n.changeLanguage(next);
  };

  const updateSetting = async (data: Record<string, any>) => {
    if (!user) return;
    await updateProfile(user.uid, data);
    setUser({ ...user, ...data });
  };

  const pickProfileImage = async () => {
    if (!ZenDnd?.pickProfileImage) {
      Alert.alert('Error', 'Gallery picker is not available in this build yet.');
      return;
    }
    try {
      const picked = await ZenDnd.pickProfileImage();
      if (picked) setPhotoURL(picked);
    } catch {
      Alert.alert('Error', 'Could not open gallery. Try again.');
    }
  };

  const takeProfilePhoto = async () => {
    if (!ZenDnd?.takeProfilePhoto) {
      Alert.alert('Error', 'Camera capture is not available in this build yet.');
      return;
    }
    try {
      const picked = await ZenDnd.takeProfilePhoto();
      if (picked) setPhotoURL(picked);
    } catch {
      Alert.alert('Error', 'Could not open camera. Try again.');
    }
  };

  const deleteProfilePhoto = async () => {
    if (!user) {
      setPhotoURL('');
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile(user.uid, { photoURL: null });
      setPhotoURL('');
      setUser({ ...user, photoURL: undefined });
    } catch {
      Alert.alert('Error', 'Could not delete profile picture. Try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const openProfilePhotoMenu = () => {
    Alert.alert(t('profilePhoto'), '', [
      { text: t('chooseFromGallery'), onPress: pickProfileImage },
      { text: t('takePhoto'), onPress: takeProfilePhoto },
      ...(photoURL ? [{ text: t('deletePhoto'), style: 'destructive' as const, onPress: deleteProfilePhoto }] : []),
      { text: t('cancel'), style: 'cancel' },
    ]);
  };

  const saveProfileIdentity = async () => {
    if (!user || !name.trim()) return;
    setSavingProfile(true);
    try {
      const nextPhotoURL = photoURL.trim() || null;
      await updateProfile(user.uid, { name: name.trim(), photoURL: nextPhotoURL });
      setUser({ ...user, name: name.trim(), photoURL: nextPhotoURL ?? undefined });
      Alert.alert(t('profileSaved'));
    } catch {
      Alert.alert('Error', 'Could not save profile. Try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const achievementBadges = getAchievementBadges(user, language);
  const selectedPublicBadges = (user?.publicAchievementBadges ?? []).slice(0, 3);
  const togglePublicBadge = async (badgeId: string, unlocked: boolean) => {
    if (!unlocked || !user) return;
    const selected = selectedPublicBadges.includes(badgeId);
    const next = selected
      ? selectedPublicBadges.filter((id) => id !== badgeId)
      : [...selectedPublicBadges, badgeId].slice(0, 3);
    if (!selected && selectedPublicBadges.length >= 3) {
      Alert.alert(
        language === 'id' ? 'Maksimal 3 badge' : 'Maximum 3 badges',
        language === 'id' ? 'Hapus salah satu badge dulu untuk memilih yang lain.' : 'Remove one badge first to choose another.',
      );
      return;
    }
    await updateSetting({ publicAchievementBadges: next });
  };

  const emergencyContactsSummary = emergencyContacts.length
    ? `${emergencyContacts.length}/5 ${language === 'id' ? 'kontak tersimpan' : 'contacts saved'}`
    : t('noContacts');

  const loadDemoData = () => {
    if (!user || seedingDemo) return;
    Alert.alert(
      language === 'id' ? 'Masukkan data dummy?' : 'Load demo data?',
      language === 'id'
        ? 'Data demo akan mengisi riwayat berkendara, leaderboard, badge, kendaraan, kontak darurat, dan news dummy untuk akun ini.'
        : 'Demo data will fill driving records, leaderboard, badges, vehicles, emergency contacts, and dummy news for this account.',
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: language === 'id' ? 'Masukkan' : 'Load',
          onPress: async () => {
            setSeedingDemo(true);
            try {
              const nextUser = await seedDemoData(user);
              setUser(nextUser);
              Alert.alert(
                language === 'id' ? 'Data dummy masuk' : 'Demo data loaded',
                language === 'id'
                  ? 'Buka Progress untuk lihat rank, badge, leaderboard, dan records. Buka News untuk data kecelakaan dan berita dummy.'
                  : 'Open Progress to see ranks, badges, leaderboard, and records. Open News to see dummy crash data and news.',
              );
            } catch {
              Alert.alert('Error', language === 'id' ? 'Data dummy gagal dimasukkan. Coba lagi.' : 'Could not load demo data. Try again.');
            } finally {
              setSeedingDemo(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('settings')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.identityCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{t('editIdentity')}</Text>
          <View style={styles.identityRow}>
            <TouchableOpacity
              style={[styles.identityAvatar, { backgroundColor: colors.primary + '22' }]}
              onPress={() => photoURL ? setSelectedPhoto(photoURL) : openProfilePhotoMenu()}
            >
              {photoURL ? (
                <Image source={{ uri: photoURL }} style={styles.identityAvatarImage} />
              ) : (
                <Text style={[styles.identityAvatarText, { color: colors.primary }]}>
                  {(name?.[0] ?? 'D').toUpperCase()}
                </Text>
              )}
            </TouchableOpacity>
            <View style={{ flex: 1, gap: 8 }}>
              <TextInput
                style={[styles.nameInput, { borderColor: colors.border, color: colors.textPrimary }]}
                value={name}
                onChangeText={setName}
                placeholder={t('displayName')}
                placeholderTextColor={colors.textMuted}
              />
              <TouchableOpacity style={styles.galleryLink} onPress={openProfilePhotoMenu}>
                <Ionicons name="image-outline" size={16} color={colors.primary} />
                <Text style={[styles.galleryLinkText, { color: colors.primary }]}>{t('changePhoto')}</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.saveProfileBtn, { backgroundColor: colors.primary }, savingProfile && { opacity: 0.6 }]}
            onPress={saveProfileIdentity}
            disabled={savingProfile}
          >
            {savingProfile ? (
              <ActivityIndicator color={colors.textOnPrimary} size="small" />
            ) : (
              <Text style={[styles.saveProfileText, { color: colors.textOnPrimary }]}>{t('saveProfile')}</Text>
            )}
          </TouchableOpacity>
        </View>

        {false && <View style={[styles.achievementCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.achievementTop}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
                {language === 'id' ? 'Badge publik' : 'Public badges'}
              </Text>
              <Text style={[styles.achievementHint, { color: colors.textMuted }]}>
                {language === 'id' ? 'Pilih sampai 3 badge untuk tampil di profil.' : 'Choose up to 3 badges to show on your profile.'}
              </Text>
            </View>
            <Text style={[styles.achievementCount, { color: colors.primary }]}>
              {`${selectedPublicBadges.length}/3`}
            </Text>
          </View>
          <View style={styles.achievementGrid}>
            {achievementBadges.map((badge) => {
              const selected = selectedPublicBadges.includes(badge.id);
              return (
                <TouchableOpacity
                  key={badge.id}
                  style={[
                    styles.achievementChip,
                    {
                      backgroundColor: selected ? `${badge.tone}18` : colors.surfaceElevated,
                      borderColor: selected ? badge.tone : colors.border,
                      opacity: badge.unlocked ? 1 : 0.48,
                    },
                  ]}
                  onPress={() => togglePublicBadge(badge.id, badge.unlocked)}
                  activeOpacity={badge.unlocked ? 0.82 : 1}
                >
                  <Ionicons name={badge.icon as any} size={17} color={selected ? badge.tone : colors.textMuted} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.achievementName, { color: selected ? badge.tone : colors.textPrimary }]} numberOfLines={1}>
                      {badge.title}
                    </Text>
                    <Text style={[styles.achievementDetail, { color: colors.textMuted }]} numberOfLines={1}>
                      {badge.detail}
                    </Text>
                  </View>
                  {selected && <Ionicons name="checkmark-circle" size={17} color={badge.tone} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>}

        <TouchableOpacity
          style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => setShowBadgeSettings(true)}
          activeOpacity={0.86}
        >
          <View style={[styles.rowIcon, { backgroundColor: colors.primary + '18' }]}>
            <Ionicons name="ribbon-outline" size={19} color={colors.primary} />
          </View>
          <View style={styles.rowMain}>
            <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>
              {language === 'id' ? 'Badge publik' : 'Public badges'}
            </Text>
            <Text style={[styles.rowHint, { color: colors.textMuted }]}>
              {language === 'id'
                ? `${selectedPublicBadges.length}/3 badge tampil di profil`
                : `${selectedPublicBadges.length}/3 badges shown on profile`}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </TouchableOpacity>

        {false && <TouchableOpacity
          style={[
            styles.demoCard,
            {
              backgroundColor: user?.demoDataEnabled ? colors.primary + '14' : colors.surface,
              borderColor: user?.demoDataEnabled ? colors.primary : colors.border,
            },
          ]}
          onPress={loadDemoData}
          activeOpacity={0.86}
          disabled={seedingDemo}
        >
          <View style={[styles.demoIcon, { backgroundColor: colors.primary + '22' }]}>
            <Ionicons name="sparkles" size={20} color={colors.primary} />
          </View>
          <View style={styles.rowMain}>
            <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>
              {language === 'id' ? 'Masukkan data dummy' : 'Load demo data'}
            </Text>
            <Text style={[styles.rowHint, { color: colors.textMuted }]}>
              {language === 'id'
                ? 'Isi records, friends leaderboard, badge, rank, kendaraan, crash data, dan news dummy.'
                : 'Fill records, friends leaderboard, badges, ranks, vehicles, crash data, and dummy news.'}
            </Text>
          </View>
          {seedingDemo ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name={user?.demoDataEnabled ? 'checkmark-circle' : 'download-outline'} size={22} color={colors.primary} />
          )}
        </TouchableOpacity>}

        <TouchableOpacity
          style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => router.push('/emergency')}
        >
          <View style={[styles.rowIcon, { backgroundColor: colors.dangerLight }]}>
            <Ionicons name="call-outline" size={19} color={colors.danger} />
          </View>
          <View style={styles.rowMain}>
            <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>{t('emergencyContacts')}</Text>
            <Text style={[styles.rowHint, { color: colors.textMuted }]}>{emergencyContactsSummary}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={toggleLanguage}
        >
          <Ionicons name="language" size={20} color={colors.textSecondary} />
          <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>{t('language')}</Text>
          <Text style={[styles.rowValue, { color: colors.textSecondary }]}>
            {language === 'en' ? 'English' : 'Indonesia'}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </TouchableOpacity>

        <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="notifications-off" size={20} color={colors.textSecondary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>{t('dndWhileDriving')}</Text>
            <Text style={[styles.rowHint, { color: colors.textMuted }]}>{t('dndWhileDrivingHint')}</Text>
          </View>
          <Switch
            value={!!user?.dndEnabled}
            onValueChange={(value) => updateSetting({ dndEnabled: value })}
            trackColor={{ false: '#D1D5DB', true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="lock-closed" size={20} color={colors.textSecondary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>{t('hideFriendProfile')}</Text>
            <Text style={[styles.rowHint, { color: colors.textMuted }]}>{t('hideFriendProfileHint')}</Text>
          </View>
          <Switch
            value={!!user?.hideFriendProfile}
            onValueChange={(value) => updateSetting({ hideFriendProfile: value })}
            trackColor={{ false: '#D1D5DB', true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        {false && <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name={isDark ? 'moon' : 'sunny'} size={20} color={isDark ? '#818CF8' : '#F59E0B'} />
          <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>
            {isDark ? t('darkMode') : t('lightMode')}
          </Text>
          <Switch
            value={isDark}
            onValueChange={toggleTheme}
            trackColor={{ false: '#D1D5DB', true: '#4F46E5' }}
            thumbColor="#FFFFFF"
          />
        </View>}

      </ScrollView>

      <Modal visible={showBadgeSettings} transparent animationType="fade">
        <TouchableOpacity style={styles.badgeOverlay} activeOpacity={1} onPress={() => setShowBadgeSettings(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.badgeModal, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <View style={styles.badgeModalTop}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.badgeModalTitle, { color: colors.textPrimary }]}>
                  {language === 'id' ? 'Badge publik' : 'Public badges'}
                </Text>
                <Text style={[styles.achievementHint, { color: colors.textMuted }]}>
                  {language === 'id' ? 'Pilih sampai 3 badge untuk tampil di profil.' : 'Choose up to 3 badges to show on your profile.'}
                </Text>
              </View>
              <Text style={[styles.achievementCount, { color: colors.primary }]}>{`${selectedPublicBadges.length}/3`}</Text>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.badgeModalContent}>
              {achievementBadges.map((badge) => {
                const selected = selectedPublicBadges.includes(badge.id);
                return (
                  <TouchableOpacity
                    key={badge.id}
                    style={[
                      styles.achievementChip,
                      {
                        backgroundColor: selected ? `${badge.tone}18` : colors.surface,
                        borderColor: selected ? badge.tone : colors.border,
                        opacity: badge.unlocked ? 1 : 0.48,
                      },
                    ]}
                    onPress={() => togglePublicBadge(badge.id, badge.unlocked)}
                    activeOpacity={badge.unlocked ? 0.82 : 1}
                  >
                    <View style={[styles.badgeMedal, { backgroundColor: `${badge.tone}18`, borderColor: badge.tone }]}>
                      <View style={[styles.badgeMedalInner, { backgroundColor: badge.tone }]}>
                        <Ionicons name={badge.icon as any} size={18} color="#FFFFFF" />
                      </View>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.achievementName, { color: selected ? badge.tone : colors.textPrimary }]} numberOfLines={1}>
                        {badge.title}
                      </Text>
                      <Text style={[styles.achievementDetail, { color: colors.textMuted }]} numberOfLines={1}>
                        {badge.detail}
                      </Text>
                    </View>
                    {selected && <Ionicons name="checkmark-circle" size={18} color={badge.tone} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: { width: 42 },
  title: { fontSize: Typography.xxl, fontWeight: '900' },
  content: { padding: Spacing.xl, gap: Spacing.sm, paddingBottom: 48 },
  identityCard: {
    borderRadius: Radius.md,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontSize: Typography.xs,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  identityAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  identityAvatarImage: { width: 64, height: 64, borderRadius: 32 },
  identityAvatarText: { fontSize: Typography.xl, fontWeight: '900' },
  nameInput: {
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: Typography.md,
    fontWeight: '800',
  },
  galleryLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  galleryLinkText: { fontSize: Typography.sm, fontWeight: '800' },
  saveProfileBtn: {
    minHeight: 42,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  saveProfileText: { fontSize: Typography.sm, fontWeight: '900' },
  achievementCard: {
    borderRadius: Radius.md,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  achievementTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  achievementHint: { fontSize: Typography.xs, fontWeight: '700', marginTop: 4 },
  achievementCount: { fontSize: Typography.sm, fontWeight: '900' },
  achievementGrid: { gap: Spacing.sm },
  achievementChip: {
    minHeight: 58,
    borderRadius: Radius.sm,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  badgeOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'flex-end',
  },
  badgeModal: {
    maxHeight: '76%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  badgeModalTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  badgeModalTitle: { fontSize: Typography.lg, fontWeight: '900' },
  badgeModalContent: { gap: Spacing.sm, paddingBottom: Spacing.xl },
  badgeMedal: {
    width: 48,
    height: 48,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
  },
  badgeMedalInner: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-45deg' }],
  },
  achievementName: { fontSize: Typography.sm, fontWeight: '900' },
  achievementDetail: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  demoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  demoIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    borderWidth: 1,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMain: { flex: 1 },
  rowLabel: { flex: 1, fontSize: Typography.md, fontWeight: '800' },
  rowValue: { fontSize: Typography.sm, fontWeight: '800' },
  rowHint: { fontSize: Typography.xs, marginTop: 4, lineHeight: 16, fontWeight: '700' },
  photoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  fullPhoto: { width: '100%', height: '72%', borderRadius: Radius.md },
});
