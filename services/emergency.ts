import { Linking } from 'react-native';
import * as Location from 'expo-location';
import type { EmergencyContact } from '../hooks/useStore';

export type EmergencyLocation = {
  latitude: number;
  longitude: number;
  address?: string;
} | null | undefined;

export const JASA_MARGA_CONTACT: EmergencyContact = {
  id: 'system-jasa-marga-14080',
  name: 'Jasa Marga',
  phone: '14080',
  relation: 'Road assistance',
  isSystem: true,
  channel: 'phone',
};

export function withEmergencyServices(contacts: EmergencyContact[]) {
  const userContacts = contacts.filter((contact) => !contact.isSystem);
  const hasJasaMarga = userContacts.some((contact) =>
    contact.phone.replace(/\D/g, '') === JASA_MARGA_CONTACT.phone,
  );
  return hasJasaMarga ? userContacts : [...userContacts, JASA_MARGA_CONTACT];
}

export function getPriorityEmergencyContact(contacts: EmergencyContact[]) {
  const list = withEmergencyServices(contacts);
  return list.find((contact) => contact.isPriority) ?? list[0] ?? null;
}

export function normalizePhoneForWhatsApp(phone: string) {
  const digits = phone.replace(/[^\d+]/g, '');
  const withoutPlus = digits.startsWith('+')
    ? digits.slice(1).replace(/\D/g, '')
    : digits.replace(/\D/g, '');

  if (withoutPlus.startsWith('0')) return `62${withoutPlus.slice(1)}`;
  if (withoutPlus.startsWith('8')) return `62${withoutPlus}`;
  return withoutPlus;
}

function formatAddress(place: Location.LocationGeocodedAddress | undefined) {
  if (!place) return undefined;
  return [
    place.name,
    place.street,
    place.district,
    place.city ?? place.subregion,
    place.region,
  ]
    .filter(Boolean)
    .filter((part, index, arr) => arr.indexOf(part) === index)
    .join(', ');
}

export async function getEmergencyLocationSnapshot(
  fallback?: EmergencyLocation,
): Promise<EmergencyLocation> {
  let coords = fallback
    ? { latitude: fallback.latitude, longitude: fallback.longitude }
    : null;

  try {
    if (!coords) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return fallback ?? null;
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      coords = {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      };
    }

    let address = fallback?.address;
    try {
      const [place] = await Location.reverseGeocodeAsync(coords);
      address = formatAddress(place) ?? address;
    } catch {}

    return {
      ...coords,
      address,
    };
  } catch {
    return fallback ?? null;
  }
}

export function buildEmergencyMessage(location?: EmergencyLocation, language = 'id') {
  const coordinates = location
    ? `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`
    : '';
  const mapsUrl = location
    ? `https://maps.google.com/?q=${location.latitude},${location.longitude}`
    : '';

  if (language === 'id') {
    return [
      'SOS. Saya butuh bantuan darurat.',
      location?.address ? `Posisi saya: ${location.address}.` : undefined,
      coordinates ? `Koordinat: ${coordinates}.` : undefined,
      mapsUrl ? `Buka Maps: ${mapsUrl}` : undefined,
    ].filter(Boolean).join('\n');
  }

  return [
    'SOS. I need emergency help.',
    location?.address ? `My position: ${location.address}.` : undefined,
    coordinates ? `Coordinates: ${coordinates}.` : undefined,
    mapsUrl ? `Open Maps: ${mapsUrl}` : undefined,
  ].filter(Boolean).join('\n');
}

export async function openEmergencyWhatsApp(
  contact: EmergencyContact,
  location?: EmergencyLocation,
  language = 'id',
) {
  if (contact.channel === 'phone' || contact.phone.replace(/\D/g, '').length <= 5) {
    await Linking.openURL(`tel:${contact.phone}`);
    return;
  }

  const phone = normalizePhoneForWhatsApp(contact.phone);
  const message = encodeURIComponent(buildEmergencyMessage(location, language));
  const appUrl = `whatsapp://send?phone=${phone}&text=${message}`;
  const webUrl = `https://wa.me/${phone}?text=${message}`;

  try {
    await Linking.openURL(appUrl);
  } catch {
    try {
      await Linking.openURL(webUrl);
    } catch {
      await Linking.openURL(`tel:${contact.phone}`);
    }
  }
}
