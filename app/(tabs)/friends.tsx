import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../hooks/useStore';
import { useTheme } from '../../context/ThemeContext';
import {
  FriendLiveLocation,
  getMutualFriendUids,
  setLocationSharing,
  subscribeFriendLocations,
  updateLiveLocation,
} from '../../services/firebase';
import { Radius, Shadow, Spacing, Typography } from '../../constants/theme';

const DEFAULT_REGION: Region = {
  latitude: -6.9175,
  longitude: 107.6191,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

function relativeTime(value?: number) {
  if (!value) return '';
  const minutes = Math.max(1, Math.round((Date.now() - value) / 60000));
  if (minutes < 60) return `${minutes}m`;
  return `${Math.round(minutes / 60)}h`;
}

function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function formatDistance(km: number) {
  if (!Number.isFinite(km)) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km >= 10 ? Math.round(km) : km.toFixed(1)} km`;
}

export default function FriendsScreen() {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const user = useStore((s) => s.user);
  const updateUser = useStore((s) => s.updateUser);
  const [sharing, setSharing] = useState(!!user?.locationSharingEnabled);
  const [friends, setFriends] = useState<FriendLiveLocation[]>([]);
  const [friendUids, setFriendUids] = useState<string[]>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [myLocation, setMyLocation] = useState<{ latitude: number; longitude: number } | null>(
    user?.liveLocation
      ? { latitude: user.liveLocation.latitude, longitude: user.liveLocation.longitude }
      : null,
  );
  const [loading, setLoading] = useState(false);
  const mapRef = useRef<MapView>(null);

  const region = myLocation
    ? { ...DEFAULT_REGION, latitude: myLocation.latitude, longitude: myLocation.longitude }
    : DEFAULT_REGION;

  useEffect(() => {
    setSharing(!!user?.locationSharingEnabled);
  }, [user?.locationSharingEnabled]);

  useEffect(() => {
    let mounted = true;
    if (!user?.uid) {
      setFriendUids([]);
      return () => { mounted = false; };
    }

    getMutualFriendUids(user.uid)
      .then((ids) => {
        if (mounted) setFriendUids(ids.length ? ids : (user.friends ?? []));
      })
      .catch(() => {
        if (mounted) setFriendUids(user.friends ?? []);
      });

    return () => { mounted = false; };
  }, [user?.uid, (user?.friends ?? []).join('|')]);

  useEffect(() => {
    return subscribeFriendLocations(friendUids, setFriends);
  }, [friendUids.join('|')]);

  useEffect(() => {
    let mounted = true;
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
      .then((current) => {
        if (!mounted) return;
        setMyLocation({
          latitude: current.coords.latitude,
          longitude: current.coords.longitude,
        });
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [user?.uid]);

  const publishLocation = async () => {
    if (!user || !sharing) return;
    const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    const next = {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
      heading: current.coords.heading ?? null,
      speed: current.coords.speed != null ? Math.max(0, current.coords.speed * 3.6) : null,
    };
    setMyLocation(next);
    await updateLiveLocation(user.uid, next);
    updateUser({ liveLocation: { ...next, updatedAt: Date.now() } });
  };

  useEffect(() => {
    if (!sharing || !user) return;
    publishLocation().catch(() => {});
    const id = setInterval(() => {
      publishLocation().catch(() => {});
    }, 10 * 1000);
    return () => clearInterval(id);
  }, [sharing, user?.uid]);

  const toggleSharing = async (next: boolean) => {
    if (!user || loading) return;
    setLoading(true);
    try {
      if (next) {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;
      }
      setSharing(next);
      await setLocationSharing(user.uid, next);
      updateUser({ locationSharingEnabled: next });
      if (next) await publishLocation();
    } finally {
      setLoading(false);
    }
  };

  const focusMe = () => {
    const loc = myLocation;
    if (!loc) return;
    mapRef.current?.animateToRegion({ ...DEFAULT_REGION, ...loc, latitudeDelta: 0.025, longitudeDelta: 0.025 }, 500);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        initialRegion={region}
        customMapStyle={isDark ? darkMapStyle : []}
      >
        {myLocation && sharing && (
          <Marker coordinate={myLocation} title={t('you')}>
            <View style={[styles.meMarker, { backgroundColor: colors.primary }]}>
              {user?.photoURL ? (
                <TouchableOpacity onPress={() => setSelectedPhoto(user.photoURL ?? null)}>
                  <Image source={{ uri: user.photoURL }} style={styles.markerPhoto} />
                </TouchableOpacity>
              ) : (
                <Ionicons name="navigate" size={18} color={colors.textOnPrimary} />
              )}
            </View>
          </Marker>
        )}
        {friends.map((friend) => (
          <Marker
            key={friend.uid}
            coordinate={{ latitude: friend.latitude, longitude: friend.longitude }}
            title={friend.name}
            description={friend.driverID}
          >
            <View style={[styles.friendMarker, { backgroundColor: colors.surfaceElevated, borderColor: colors.primary }]}>
              {friend.photoURL ? (
                <TouchableOpacity onPress={() => setSelectedPhoto(friend.photoURL ?? null)}>
                  <Image source={{ uri: friend.photoURL }} style={styles.markerPhoto} />
                </TouchableOpacity>
              ) : (
                <Text style={[styles.friendInitial, { color: colors.primary }]}>
                  {(friend.name?.[0] ?? '?').toUpperCase()}
                </Text>
              )}
            </View>
          </Marker>
        ))}
      </MapView>

      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{t('friendsMap')}</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('friendsMapHint')}</Text>
        </View>
        <TouchableOpacity style={[styles.locateBtn, { backgroundColor: colors.surface }]} onPress={focusMe}>
          <Ionicons name="locate" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={[styles.panel, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }, Shadow.card]}>
        <View style={styles.shareRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.shareTitle, { color: colors.textPrimary }]}>{t('shareLiveLocation')}</Text>
            <Text style={[styles.shareSub, { color: colors.textSecondary }]}>{t('shareLiveLocationHint')}</Text>
          </View>
          {loading ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Switch value={sharing} onValueChange={toggleSharing} thumbColor={sharing ? colors.primary : undefined} />
          )}
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        {friends.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted }]}>{t('noFriendsSharing')}</Text>
        ) : (
          friends.slice(0, 4).map((friend) => {
            const distanceText = myLocation
              ? formatDistance(distanceKm(myLocation, { latitude: friend.latitude, longitude: friend.longitude }))
              : '';
            const meta = [
              distanceText,
              friend.speed != null ? `${Math.round(friend.speed)} km/h` : t('online'),
              relativeTime(friend.updatedAt),
            ].filter(Boolean).join(' - ');

            return (
              <View key={friend.uid} style={styles.friendRow}>
                <TouchableOpacity
                  style={[styles.friendAvatar, { backgroundColor: colors.primary + '22' }]}
                  onPress={() => friend.photoURL && setSelectedPhoto(friend.photoURL)}
                  activeOpacity={friend.photoURL ? 0.8 : 1}
                >
                  {friend.photoURL ? (
                    <Image source={{ uri: friend.photoURL }} style={styles.friendAvatarImage} />
                  ) : (
                    <Text style={[styles.friendAvatarText, { color: colors.primary }]}>
                      {(friend.name?.[0] ?? '?').toUpperCase()}
                    </Text>
                  )}
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.friendName, { color: colors.textPrimary }]} numberOfLines={1}>{friend.name}</Text>
                  <Text style={[styles.friendMeta, { color: colors.textSecondary }]} numberOfLines={1}>{meta}</Text>
                </View>
              </View>
            );
          })
        )}
      </View>

      <Modal visible={!!selectedPhoto} transparent animationType="fade">
        <TouchableOpacity style={styles.photoOverlay} activeOpacity={1} onPress={() => setSelectedPhoto(null)}>
          {selectedPhoto && <Image source={{ uri: selectedPhoto }} style={styles.fullPhoto} resizeMode="contain" />}
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#1f1f1f' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8f8f8f' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1f1f1f' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2c2c2c' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#111827' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
];

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    position: 'absolute',
    top: 52,
    left: Spacing.lg,
    right: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  title: { fontSize: Typography.xl, fontWeight: '900' },
  subtitle: { fontSize: Typography.xs, fontWeight: '700', marginTop: 2 },
  locateBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    bottom: 88,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  shareTitle: { fontSize: Typography.md, fontWeight: '900' },
  shareSub: { fontSize: Typography.xs, fontWeight: '700', marginTop: 2, lineHeight: 16 },
  divider: { height: 1, marginVertical: Spacing.md },
  empty: { fontSize: Typography.sm, fontWeight: '700', textAlign: 'center', paddingVertical: Spacing.sm },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 5 },
  friendAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  friendAvatarImage: { width: 34, height: 34, borderRadius: 17 },
  friendAvatarText: { fontWeight: '900', fontSize: Typography.sm },
  friendName: { fontSize: Typography.sm, fontWeight: '900' },
  friendMeta: { fontSize: Typography.xs, fontWeight: '700', marginTop: 1 },
  friendMarker: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  friendInitial: { fontSize: Typography.md, fontWeight: '900' },
  markerPhoto: { width: 36, height: 36, borderRadius: 18 },
  meMarker: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  photoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  fullPhoto: { width: '100%', height: '72%', borderRadius: Radius.md },
});
