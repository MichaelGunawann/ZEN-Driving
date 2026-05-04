// app/emergency.tsx
import { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  FlatList, Alert, Linking,
} from 'react-native';
import * as Contacts from 'expo-contacts';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useStore, EmergencyContact } from '../hooks/useStore';
import { saveEmergencyContacts } from '../services/firebase';
import { Colors, Spacing, Radius, Typography } from '../constants/theme';

export default function EmergencyScreen() {
  const { t } = useTranslation();
  const contacts = useStore((s) => s.emergencyContacts);
  const addEmergencyContact = useStore((s) => s.addEmergencyContact);
  const removeEmergencyContact = useStore((s) => s.removeEmergencyContact);
  const user = useStore((s) => s.user);

  const pickContact = async () => {
    const { status } = await Contacts.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please allow access to contacts in Settings.');
      return;
    }

    const { data } = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
    });

    if (data.length === 0) {
      Alert.alert('No contacts found');
      return;
    }

    // Show a simple picker via Alert (for full UX, you can use a FlatList modal)
    // Here we use expo-contacts to let the user pick
    const result = await Contacts.presentContactPickerAsync();
    if (!result) return;

    const phone = result.phoneNumbers?.[0]?.number;
    const name = result.name;

    if (!name || !phone) {
      Alert.alert('Invalid contact', 'This contact has no phone number.');
      return;
    }

    // Check duplicate
    if (contacts.some((c) => c.phone === phone)) {
      Alert.alert('Already added', 'This contact is already in your emergency list.');
      return;
    }

    if (contacts.length >= 5) {
      Alert.alert('Limit reached', 'You can add up to 5 emergency contacts.');
      return;
    }

    const newContact: EmergencyContact = {
      id: Date.now().toString(),
      name,
      phone,
    };
    addEmergencyContact(newContact);

    // Save to Firebase
    if (user) {
      await saveEmergencyContacts(user.uid, [...contacts, newContact]).catch(() => {});
    }
  };

  const removeContact = (id: string) => {
    Alert.alert('Remove Contact', 'Remove this emergency contact?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: async () => {
          removeEmergencyContact(id);
          if (user) {
            const updated = contacts.filter((c) => c.id !== id);
            await saveEmergencyContacts(user.uid, updated).catch(() => {});
          }
        },
      },
    ]);
  };

  const callContact = (phone: string) => {
    Linking.openURL(`tel:${phone}`);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('emergencyTitle')}</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Info banner */}
      <View style={styles.infoBanner}>
        <Ionicons name="information-circle" size={18} color={Colors.info} />
        <Text style={styles.infoText}>
          These contacts appear as a quick-call button during your drive. Max 5 contacts.
        </Text>
      </View>

      {/* Contact list */}
      <FlatList
        data={contacts}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="people-outline" size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>{t('noContacts')}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.contactCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{item.name[0].toUpperCase()}</Text>
            </View>
            <View style={styles.contactInfo}>
              <Text style={styles.contactName}>{item.name}</Text>
              <Text style={styles.contactPhone}>{item.phone}</Text>
            </View>
            <TouchableOpacity
              style={styles.callBtn}
              onPress={() => callContact(item.phone)}
            >
              <Ionicons name="call" size={18} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.removeBtn}
              onPress={() => removeContact(item.id)}
            >
              <Ionicons name="trash-outline" size={18} color={Colors.danger} />
            </TouchableOpacity>
          </View>
        )}
      />

      {/* Add contact button */}
      {contacts.length < 5 && (
        <TouchableOpacity style={styles.addBtn} onPress={pickContact}>
          <Ionicons name="person-add" size={20} color={Colors.textOnPrimary} />
          <Text style={styles.addBtnText}>{t('pickFromContacts')}</Text>
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: Typography.lg, fontWeight: '700', color: Colors.textPrimary },

  infoBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    backgroundColor: Colors.info + '15',
    margin: Spacing.lg, borderRadius: Radius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.info + '40',
  },
  infoText: { flex: 1, fontSize: Typography.sm, color: Colors.textSecondary, lineHeight: 18 },

  listContent: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: Spacing.md },
  emptyText: { color: Colors.textMuted, fontSize: Typography.md },

  contactCard: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    padding: Spacing.lg, borderWidth: 1, borderColor: Colors.border,
  },
  avatar: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: Colors.dangerLight,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: Colors.danger, fontWeight: '800', fontSize: Typography.xl },
  contactInfo: { flex: 1 },
  contactName: { fontSize: Typography.md, fontWeight: '600', color: Colors.textPrimary },
  contactPhone: { fontSize: Typography.sm, color: Colors.textSecondary, marginTop: 2 },

  callBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  removeBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.dangerLight,
    alignItems: 'center', justifyContent: 'center',
  },

  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    margin: Spacing.xl, padding: Spacing.lg, gap: Spacing.sm,
  },
  addBtnText: { color: Colors.textOnPrimary, fontWeight: '700', fontSize: Typography.md },
});
