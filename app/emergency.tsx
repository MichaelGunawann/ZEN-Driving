// app/emergency.tsx
import { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  FlatList, Alert,
} from 'react-native';
import * as Contacts from 'expo-contacts';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useStore, EmergencyContact } from '../hooks/useStore';
import { saveEmergencyContacts } from '../services/firebase';
import { getEmergencyLocationSnapshot, openEmergencyWhatsApp, withEmergencyServices } from '../services/emergency';
import { useTheme } from '../context/ThemeContext';
import i18n from '../constants/i18n';
import { Spacing, Radius, Typography } from '../constants/theme';

export default function EmergencyScreen() {
  const { t } = useTranslation();
  const contacts = useStore((s) => s.emergencyContacts);
  const addEmergencyContact = useStore((s) => s.addEmergencyContact);
  const setEmergencyContacts = useStore((s) => s.setEmergencyContacts);
  const user = useStore((s) => s.user);
  const { colors } = useTheme();
  const displayContacts = withEmergencyServices(contacts);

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
      isPriority: contacts.length === 0,
      channel: 'whatsapp',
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
          const updated = contacts.filter((c) => c.id !== id);
          if (updated.length > 0 && !updated.some((c) => c.isPriority)) {
            updated[0] = { ...updated[0], isPriority: true };
          }
          setEmergencyContacts(updated);
          if (user) {
            await saveEmergencyContacts(user.uid, updated).catch(() => {});
          }
        },
      },
    ]);
  };

  const setPriorityContact = async (contact: EmergencyContact) => {
    if (contact.isSystem) return;
    const updated = contacts.map((c) => ({ ...c, isPriority: c.id === contact.id }));
    setEmergencyContacts(updated);
    if (user) await saveEmergencyContacts(user.uid, updated).catch(() => {});
  };

  const callContact = async (contact: EmergencyContact) => {
    const location = await getEmergencyLocationSnapshot();
    openEmergencyWhatsApp(contact, location, i18n.language);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('emergencyTitle')}</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Info banner */}
      <View style={[styles.infoBanner, { backgroundColor: colors.info + '15', borderColor: colors.info + '40' }]}>
        <Ionicons name="information-circle" size={18} color={colors.info} />
        <Text style={[styles.infoText, { color: colors.textSecondary }]}>{t('emergencyInfo')}</Text>
      </View>

      {/* Contact list */}
      <FlatList
        data={displayContacts}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="people-outline" size={48} color={colors.textMuted} />
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('noContacts')}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.contactCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.avatar, { backgroundColor: item.isSystem ? colors.warningLight : colors.dangerLight }]}>
              <Text style={[styles.avatarText, { color: item.isSystem ? colors.warning : colors.danger }]}>{item.name[0].toUpperCase()}</Text>
            </View>
            <View style={styles.contactInfo}>
              <Text style={[styles.contactName, { color: colors.textPrimary }]}>{item.name}</Text>
              <Text style={[styles.contactPhone, { color: colors.textSecondary }]}>
                {[item.phone, item.relation].filter(Boolean).join(' - ')}
              </Text>
            </View>
            {!item.isSystem && (
              <TouchableOpacity
                style={[styles.priorityBtn, { backgroundColor: item.isPriority ? colors.warningLight : colors.surfaceElevated }]}
                onPress={() => setPriorityContact(item)}
              >
                <Ionicons name={item.isPriority ? 'star' : 'star-outline'} size={18} color={colors.warning} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.callBtn, { backgroundColor: item.channel === 'phone' ? colors.warning : colors.primary }]}
              onPress={() => callContact(item)}
            >
              <Ionicons name={item.channel === 'phone' ? 'call' : 'logo-whatsapp'} size={18} color="#fff" />
            </TouchableOpacity>
            {!item.isSystem && (
              <TouchableOpacity
                style={[styles.removeBtn, { backgroundColor: colors.dangerLight }]}
                onPress={() => removeContact(item.id)}
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </TouchableOpacity>
            )}
          </View>
        )}
      />

      {/* Add contact button */}
      {contacts.length < 5 && (
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: colors.primary }]} onPress={pickContact}>
          <Ionicons name="person-add" size={20} color={colors.textOnPrimary} />
          <Text style={[styles.addBtnText, { color: colors.textOnPrimary }]}>{t('pickFromContacts')}</Text>
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: Typography.lg, fontWeight: '700' },

  infoBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    margin: Spacing.lg, borderRadius: Radius.md,
    padding: Spacing.md, borderWidth: 1,
  },
  infoText: { flex: 1, fontSize: Typography.sm, lineHeight: 18 },

  listContent: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: Spacing.md },
  emptyText: { fontSize: Typography.md },

  contactCard: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderRadius: Radius.lg,
    padding: Spacing.lg, borderWidth: 1,
  },
  avatar: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontWeight: '800', fontSize: Typography.xl },
  contactInfo: { flex: 1 },
  contactName: { fontSize: Typography.md, fontWeight: '600' },
  contactPhone: { fontSize: Typography.sm, marginTop: 2 },

  callBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  priorityBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  removeBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },

  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: Radius.lg,
    margin: Spacing.xl, padding: Spacing.lg, gap: Spacing.sm,
  },
  addBtnText: { fontWeight: '700', fontSize: Typography.md },
});
