import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useStore } from '../hooks/useStore';
import { getProfile, sendFriendRequestByDriverID } from '../services/firebase';
import { useTheme } from '../context/ThemeContext';
import { Radius, Spacing, Typography } from '../constants/theme';

export default function AddFriendLinkScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ driverID?: string }>();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const [driverID, setDriverID] = useState(String(params.driverID ?? '').toUpperCase());
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    if (!user) {
      router.replace('/auth/login');
      return;
    }
    if (!driverID.trim()) return;
    setLoading(true);
    try {
      const friend = await sendFriendRequestByDriverID(user.uid, driverID.trim().toUpperCase());
      const fresh = await getProfile(user.uid);
      if (fresh) setUser(fresh);
      Alert.alert(
        friend.status === 'accepted' ? t('friendRequestAccepted') : t('friendRequestSent'),
        friend.name,
        [{ text: t('ok'), onPress: () => router.replace('/(tabs)/progress') }],
      );
    } catch (e: any) {
      Alert.alert('Error', e.message ?? t('driverIDNotFound'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
      </TouchableOpacity>
      <View style={styles.content}>
        <Ionicons name="person-add" size={42} color={colors.primary} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('addFriend')}</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary }]}
          value={driverID}
          onChangeText={(value) => setDriverID(value.toUpperCase())}
          placeholder="ZD-XXXXXX"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="characters"
        />
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.primary }, loading && { opacity: 0.6 }]}
          onPress={handleAdd}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={colors.textOnPrimary} />
          ) : (
            <Text style={[styles.addText, { color: colors.textOnPrimary }]}>{t('add')}</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  backBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', margin: Spacing.lg },
  content: { flex: 1, justifyContent: 'center', padding: Spacing.xl, gap: Spacing.lg },
  title: { fontSize: Typography.xxl, fontWeight: '900' },
  input: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.lg, fontSize: Typography.lg, fontWeight: '900' },
  addBtn: { minHeight: 52, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  addText: { fontSize: Typography.md, fontWeight: '900' },
});
