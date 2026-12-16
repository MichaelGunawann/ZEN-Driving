// app/drive.tsx — ZEN Driving Navigation Screen
// ✅ Traffic colors: blue/yellow/red based on leg duration_in_traffic ratio
// ✅ Normal road traffic: showsTraffic={true} (Google's native layer)
// ✅ Theme-aware: key={isDark?'dark':'light'} forces MapView remount on theme change
// ✅ Alt routes: tappable dimmed polylines + panel
// ✅ Passed route: gray
// ✅ Rerouting: off route / wrong turn → fast debounced refetch
// ✅ Camera: map rotates to the road bearing (Google Maps style)
// ✅ Custom marker: blue circle + road-up arrow during navigation
// ✅ Records fix: date, startTime, endTime saved correctly
// ✅ Points fix: set+merge so totalScore/totalTrips always increment

import { useEffect, useRef, useState } from 'react';
// add these to your useStore destructure

// add getProfile import — wherever your firebase service exports it
import {
  View, Text, StyleSheet, TouchableOpacity,
  Alert, Linking, Modal, TextInput, FlatList,
  ActivityIndicator, Keyboard, TouchableWithoutFeedback,
  Vibration, useWindowDimensions, Animated, Platform, NativeModules,
  AppState, BackHandler, PermissionsAndroid,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useStore, type PreDriveCheck } from '../hooks/useStore';
import { useGPS } from '../hooks/useGPS';
import { AlertType } from '../components/SafetyAlertModal';
import { saveDriveSession, getProfile, updateProfile } from '../services/firebase';
import {
  getEmergencyLocationSnapshot,
  getPriorityEmergencyContact,
  openEmergencyWhatsApp,
  withEmergencyServices,
} from '../services/emergency';
import { useTheme } from '../context/ThemeContext';
import { Colors, Spacing, Radius, Shadow, Typography } from '../constants/theme';
import { SafeAreaView } from 'react-native-safe-area-context';
import i18n from '../constants/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  applyDistanceToPrimaryVehicle,
  getNearMaintenanceItems,
  maintenanceLabelKey,
} from '../services/vehicleMaintenance';
import { showRandomCachedNewsNotification } from '../services/newsNotifications';

const GOOGLE_API_KEY      = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
const REROUTE_THRESHOLD_M = 42;
const REROUTE_DEBOUNCE_MS = 700;
const REROUTE_MIN_INTERVAL_MS = 6000;
const REROUTE_CONFIRM_MS = 1500;
const REROUTE_CONFIRM_TICKS = 2;
const WRONG_TURN_THRESHOLD_M = 28;
const WRONG_TURN_HEADING_DEG = 68;
const WRONG_DIRECTION_HEADING_DEG = 135;
const WRONG_DIRECTION_MIN_SPEED_KMH = 8;
const STEP_ADVANCE_M      = 10;
const GPS_HEADING_MIN_MOVE_M = 5;
const AUTO_RELOCK_MS      = 5000;
const NAV_FOLLOW_ZOOM     = 18.2;
const NAV_FOLLOW_PITCH    = 45;
const NAV_LOOKAHEAD_M     = 85;
const NAV_LOOKAHEAD_LS_M  = 65;
const RECENT_DESTINATIONS_KEY = 'zen_recent_destinations_v1';
const CRASH_AHEAD_CACHE_KEY = 'zen_route_crash_news_v1';
const ROUTE_START_WARMUP_MS = 18000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const CRASH_AHEAD_NEWS_WINDOW_MS = 48 * 60 * 60 * 1000;
const DEFAULT_REGION = {
  latitude: -6.9175,
  longitude: 107.6191,
  latitudeDelta: 0.04,
  longitudeDelta: 0.04,
};

const ZenDnd = NativeModules.ZenDnd as
  | {
      hasPolicyAccess: () => Promise<boolean>;
      openPolicyAccessSettings: () => void;
      setDndEnabled: (enabled: boolean) => Promise<boolean>;
      playSafetyAlert: () => Promise<boolean>;
      playSafetyAlertOnce?: () => Promise<boolean>;
      playDrivingVoiceAlert?: (type: 'overspeeding' | 'aggressive', language: string, loop: boolean) => Promise<boolean>;
      stopSafetyAlert: () => Promise<boolean>;
      enterPictureInPicture?: () => Promise<boolean>;
      setAutoPictureInPicture?: (enabled: boolean) => Promise<boolean>;
      suppressAutoPictureInPicture?: (durationMs: number) => Promise<boolean>;
      showFamilyDrivingReminder?: (language: string) => Promise<boolean>;
      showVehicleMaintenanceReminder?: (language: string, vehicleName: string, detail: string) => Promise<boolean>;
      showNewsUpdateNotification?: (language: string, title: string, detail: string) => Promise<boolean>;
      startSpeechRecognition?: (language: string) => Promise<string | null>;
    }
  | undefined;

// Google Maps exact colors
const ROUTE_BLUE     = '#4285F4';
const ROUTE_CASING   = '#FFFFFF';
const ROUTE_GRAY     = '#9AA0A6';
const ROUTE_YELLOW   = '#F9A825';
const ROUTE_ORANGE   = '#E65100';
const ROUTE_RED      = '#B71C1C';
const NAV_GREEN      = '#1E8E3E';
const NAV_GREEN_DARK = '#137333';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}
function pad(n: number) { return String(n).padStart(2, '0'); }

function decodePolyline(encoded: string) {
  const pts: LatLng[] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < encoded.length) {
    let b, shift = 0, result = 0;
    do { b = encoded.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { b = encoded.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    pts.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return pts;
}

function distM(a: LatLng, b: LatLng) {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const s1 = Math.sin(dLat / 2), s2 = Math.sin(dLon / 2);
  const aa = s1*s1 + Math.cos((a.latitude*Math.PI)/180)*Math.cos((b.latitude*Math.PI)/180)*s2*s2;
  return R * 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa));
}

function distToPolyline(p: LatLng, poly: LatLng[]) {
  let min = Infinity;
  for (const pt of poly) { const d = distM(p, pt); if (d < min) min = d; }
  return min;
}

function getBearing(a: LatLng, b: LatLng) {
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1)*Math.sin(lat2) - Math.sin(lat1)*Math.cos(lat2)*Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function offsetCoordinate(from: LatLng, bearingDeg: number, meters: number): LatLng {
  const radius = 6378137;
  const bearing = (bearingDeg * Math.PI) / 180;
  const lat1 = (from.latitude * Math.PI) / 180;
  const lon1 = (from.longitude * Math.PI) / 180;
  const distance = meters / radius;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(distance) +
    Math.cos(lat1) * Math.sin(distance) * Math.cos(bearing),
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(distance) * Math.cos(lat1),
    Math.cos(distance) - Math.sin(lat1) * Math.sin(lat2),
  );
  return { latitude: (lat2 * 180) / Math.PI, longitude: (lon2 * 180) / Math.PI };
}

function smoothHeading(previous: number, next: number) {
  const delta = ((((next - previous) % 360) + 540) % 360) - 180;
  return (previous + delta * 0.22 + 360) % 360;
}

function headingDelta(a: number, b: number) {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180);
}

function closestPointIndex(point: LatLng, points: LatLng[]) {
  let closestIdx = 0;
  let minD = Infinity;
  points.forEach((pt, i) => {
    const d = distM(point, pt);
    if (d < minD) {
      minD = d;
      closestIdx = i;
    }
  });
  return { closestIdx, distance: minD };
}

function closestPointOnSegment(point: LatLng, a: LatLng, b: LatLng) {
  const avgLat = ((point.latitude + a.latitude + b.latitude) / 3) * Math.PI / 180;
  const metersPerLat = 111320;
  const metersPerLng = Math.max(1, Math.cos(avgLat) * 111320);
  const px = (point.longitude - a.longitude) * metersPerLng;
  const py = (point.latitude - a.latitude) * metersPerLat;
  const bx = (b.longitude - a.longitude) * metersPerLng;
  const by = (b.latitude - a.latitude) * metersPerLat;
  const lenSq = bx * bx + by * by;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / lenSq)) : 0;
  const closest = {
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
  };
  return {
    t,
    closest,
    distance: distM(point, closest),
  };
}

function stepProgressFromLocation(point: LatLng, step: NavStep) {
  if (step.polyline.length < 2) {
    const remainingDistance = distM(point, step.endLocation);
    return { closestIdx: 0, remainingDistance, completion: remainingDistance < STEP_ADVANCE_M ? 1 : 0 };
  }

  let totalLength = 0;
  let distanceBefore = 0;
  let best = {
    closestIdx: 0,
    distance: Infinity,
    distanceAlong: 0,
  };

  for (let i = 0; i < step.polyline.length - 1; i++) {
    const start = step.polyline[i];
    const end = step.polyline[i + 1];
    const segmentLength = distM(start, end);
    const projected = closestPointOnSegment(point, start, end);
    const distanceAlong = distanceBefore + segmentLength * projected.t;
    if (projected.distance < best.distance) {
      best = {
        closestIdx: projected.t > 0.55 ? i + 1 : i,
        distance: projected.distance,
        distanceAlong,
      };
    }
    distanceBefore += segmentLength;
    totalLength += segmentLength;
  }

  const rawRemaining = Math.max(0, totalLength - best.distanceAlong);
  const scaledRemaining = step.distanceValue > 0 && totalLength > 0
    ? rawRemaining * (step.distanceValue / totalLength)
    : rawRemaining;
  const remainingDistance = Math.max(
    0,
    Math.min(step.distanceValue || Infinity, scaledRemaining + Math.min(best.distance, 18)),
  );
  const completion = step.distanceValue > 0
    ? Math.max(0, Math.min(1, 1 - remainingDistance / step.distanceValue))
    : 0;
  return { closestIdx: best.closestIdx, remainingDistance, completion };
}

function remainingRouteStats(route: RouteOption, stepIdx: number, point: LatLng | null) {
  if (!route.steps.length) return { distanceM: 0, durationSec: 0 };
  let distanceM = 0;
  let durationSec = 0;

  route.steps.forEach((step, idx) => {
    if (idx < stepIdx) return;
    if (idx === stepIdx && point) {
      const progress = stepProgressFromLocation(point, step);
      const stepDistance = Math.max(1, step.distanceValue);
      const remainingRatio = Math.max(0, Math.min(1, progress.remainingDistance / stepDistance));
      distanceM += progress.remainingDistance;
      durationSec += Math.max(0, Math.round((step.durationTrafficS || step.durationSec) * remainingRatio));
      return;
    }
    distanceM += step.distanceValue;
    durationSec += step.durationTrafficS || step.durationSec;
  });

  return { distanceM, durationSec };
}

function formatRemainingEta(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
}

function formatArrivalTime(seconds: number) {
  const arrival = new Date(Date.now() + Math.max(0, seconds) * 1000);
  return arrival.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function roadBearing(points: LatLng[], closestIdx: number, fallback: LatLng | null) {
  if (points.length < 2) return 0;
  const startIdx = Math.max(0, Math.min(closestIdx, points.length - 1));
  const start = fallback ?? points[startIdx];
  let previous = points[startIdx];
  let travelled = 0;

  for (let i = startIdx + 1; i < points.length; i++) {
    travelled += distM(previous, points[i]);
    previous = points[i];
    if (travelled >= 28) return getBearing(start, points[i]);
  }

  return getBearing(points[Math.max(0, points.length - 2)], points[points.length - 1]);
}

function navigationBearing(
  route: RouteOption | null | undefined,
  step: NavStep | undefined,
  routeIdx: number,
  point: LatLng | null,
) {
  const stepPolyline = step?.polyline;
  if (point && stepPolyline && stepPolyline.length > 1) {
    const { closestIdx } = closestPointIndex(point, stepPolyline);
    return roadBearing(stepPolyline, closestIdx, point);
  }
  if (route?.overviewCoords?.length) {
    return roadBearing(route.overviewCoords, routeIdx, point);
  }
  return 0;
}

function numberWordToInt(value: string | undefined) {
  if (!value) return undefined;
  const asNumber = Number(value);
  if (Number.isFinite(asNumber)) return asNumber;
  const normalized = value.toLowerCase();
  if (normalized === 'two' || normalized === 'dua') return 2;
  if (normalized === 'three' || normalized === 'tiga') return 3;
  return undefined;
}

function laneGuidanceFromInstruction(instruction: string, maneuver: string): LaneGuidance | null {
  const lower = instruction.toLowerCase();
  const normalizedManeuver = maneuver.toLowerCase();
  const mentionsLane = /\b(lane|lanes|lajur|jalur)\b/.test(lower);
  const branchyRoad =
    /(fork|ramp|merge|exit|flyover|branch|split|cabang|bercabang|simpang|keluar|jalan layang|layang)/.test(lower) ||
    /(fork|ramp|merge)/.test(normalizedManeuver);
  const keepInstruction = normalizedManeuver.includes('keep') || lower.includes('keep') || lower.includes('tetap');
  const turnInstruction = normalizedManeuver.includes('turn') || lower.includes('turn') || lower.includes('belok');
  const direction =
    lower.includes('right') || lower.includes('kanan') || normalizedManeuver.includes('right') ? 'right' :
    lower.includes('left') || lower.includes('kiri') || normalizedManeuver.includes('left') ? 'left' :
    branchyRoad || keepInstruction ? 'center' :
    null;

  if (!direction || !mentionsLane) return null;

  const countMatch =
    lower.match(/\b(\d+|two|three|dua|tiga)\s+(?:left|right|center|kiri|kanan|tengah)?\s*(?:lane|lanes|lajur|jalur)\b/) ??
    lower.match(/\b(?:left|right|center|kiri|kanan|tengah)\s+(\d+|two|three|dua|tiga)\s+(?:lane|lanes|lajur|jalur)\b/);
  const count = Math.max(1, Math.min(4, numberWordToInt(countMatch?.[1]) ?? (direction === 'center' ? 2 : 1)));
  const isId = i18n.language === 'id';
  const side = direction === 'right'
    ? (isId ? 'kanan' : 'right')
    : direction === 'left'
      ? (isId ? 'kiri' : 'left')
      : (isId ? 'tengah' : 'center');
  return {
    direction,
    count,
    text: isId
      ? (count > 1 ? `Pakai ${count} lajur ${side}` : `Pakai lajur ${side}`)
      : (count > 1 ? `Use the ${side} ${count} lanes` : `Use the ${side} lane`),
  };
}

function calculateDrivePoints(durationSeconds: number, speedingEvents: number, aggressiveEvents: number) {
  const minutes = Math.max(1, durationSeconds / 60);
  if (speedingEvents + aggressiveEvents === 0) {
    return Math.max(1, Math.round(minutes * 1.5));
  }
  const eventPenalty = speedingEvents * 8 + aggressiveEvents * 12;
  const durationMultiplier = Math.max(1, minutes / 30);
  return -Math.ceil(eventPenalty * durationMultiplier);
}

function driveSummarySafetyMessage(speedingEvents: number, aggressiveEvents: number, language: string) {
  const isId = language === 'id';
  if (speedingEvents + aggressiveEvents === 0) {
    return isId
      ? 'Terima kasih telah menjadi pengemudi yang bijak hari ini dengan tetap mematuhi batas kecepatan.'
      : 'Thank you for driving wisely today and respecting the speed limit.';
  }
  if (aggressiveEvents > 0) {
    return isId
      ? 'Jaga jarak aman kendaraan Anda sekarang. Berikan ruang untuk keselamatan diri Anda.'
      : 'Keep a safer following distance next time. Give yourself room to stay safe.';
  }
  return isId
    ? 'Jangan biarkan orang tersayang menunggu terlalu lama dalam rasa cemas. Kurangi kecepatan Anda.'
    : 'Do not leave loved ones waiting in worry. Lower your speed next time.';
}

function profileRiskLevel(user: ReturnType<typeof useStore.getState>['user']) {
  const profile = user?.driverProfile;
  let risk = 0;
  if (!profile) return risk;
  if (profile.ageRange === '17-25') risk += 1;
  if (profile.drivingExperience === '<1') risk += 1;
  if (profile.speedingFrequency === 'sering' || profile.speedingFrequency === 'sangat-sering') risk += 1;
  if (profile.phoneWhileDriving === 'sering' || profile.phoneWhileDriving === 'selalu') risk += 1;
  if (profile.hadTollAccident) risk += 1;
  if ((user?.totalTrips ?? 0) >= 3) {
    const avg = (user?.totalScore ?? 0) / Math.max(1, user?.totalTrips ?? 1);
    if (avg < 70) risk += 1;
  }
  return risk;
}

function drowsyTiming(kssScore: number | null | undefined, isTired: boolean | null | undefined, risk: number) {
  const riskCut = risk >= 3 ? 5 : risk >= 1 ? 3 : 0;
  const kss = kssScore ?? 0;
  if (kss >= 9) return { type: 'veryDrowsy' as AlertType, firstMin: 5, repeatMin: 60 };
  if (kss >= 8) return { type: 'veryDrowsy' as AlertType, firstMin: Math.max(5, 10 - riskCut), repeatMin: 60 };
  if (kss >= 7) return { type: 'drowsy' as AlertType, firstMin: Math.max(10, 15 - riskCut), repeatMin: 60 };
  if (kss >= 5 || isTired) return { type: 'drowsy' as AlertType, firstMin: Math.max(20, 30 - riskCut), repeatMin: 60 };
  return null;
}

function shouldUseIndonesian() {
  return i18n.language === 'id';
}

function createReadinessResult(level: ReadinessRiskLevel, score: number): ReadinessResult {
  const isId = shouldUseIndonesian();
  if (level === 'low') {
    return {
      level,
      score,
      title: isId ? 'LAYAK BERKENDARA' : 'READY TO DRIVE',
      message: isId
        ? 'Kondisi Anda menunjukkan kesiapan yang baik untuk berkendara. Tetap jaga fokus dan keselamatan selama perjalanan.'
        : 'Your condition shows good readiness to drive. Keep your focus and safety throughout the trip.',
      nudgeMessage: isId
        ? 'Tetap jaga jarak aman untuk melindungi diri Anda dan pengguna jalan lainnya.'
        : 'Keep a safe following distance to protect yourself and other road users.',
      intervalMinutes: 60,
    };
  }
  if (level === 'medium') {
    return {
      level,
      score,
      title: isId ? 'LAYAK BERKENDARA DENGAN PERHATIAN' : 'DRIVE WITH EXTRA CARE',
      message: isId
        ? 'Kondisi Anda menunjukkan tanda-tanda kelelahan ringan. Istirahat yang cukup dapat membantu menjaga fokus selama perjalanan.'
        : 'Your condition shows mild fatigue signs. Enough rest can help maintain focus during the drive.',
      nudgeMessage: isId
        ? 'Apakah Anda masih merasa fokus? Jika mulai lelah, pertimbangkan beristirahat di rest area berikutnya.'
        : 'Do you still feel focused? If fatigue starts, consider resting at the next rest area.',
      intervalMinutes: 30,
    };
  }
  return {
    level,
    score,
    title: isId ? 'TIDAK DIREKOMENDASIKAN BERKENDARA' : 'DRIVING NOT RECOMMENDED',
    message: isId
      ? 'Kondisi Anda menunjukkan kelelahan yang tinggi. Disarankan untuk beristirahat terlebih dahulu sebelum memulai perjalanan.'
      : 'Your condition shows high fatigue. Rest first before starting the trip.',
    nudgeMessage: isId
      ? 'Anda berisiko mengalami penurunan konsentrasi. Segera beristirahat di rest area terdekat.'
      : 'You are at risk of reduced concentration. Rest at the nearest rest area as soon as possible.',
    intervalMinutes: 15,
  };
}

function decodeNewsText(value: string) {
  return value
    .replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function evaluateReadiness(check: {
  kssScore: number | null;
  tiredLevel: 'energetic' | 'normal' | 'tired' | null;
  emotionLevel: 'calm' | 'uneasy' | 'stressed' | null;
  phoneFocus: 'away' | 'reminder' | 'distracted' | null;
}): ReadinessResult {
  const kssDeduction = check.kssScore === 3 ? 35 : check.kssScore === 2 ? 15 : 0;
  const sleepDeduction = check.tiredLevel === 'tired' ? 25 : check.tiredLevel === 'normal' ? 10 : 0;
  const conditionDeduction = check.emotionLevel === 'stressed' ? 15 : check.emotionLevel === 'uneasy' ? 5 : 0;
  const score = Math.max(0, 100 - kssDeduction - sleepDeduction - conditionDeduction);
  const forcedHighRisk =
    check.kssScore === 3 &&
    (check.tiredLevel === 'tired' || check.emotionLevel === 'stressed');

  if (!forcedHighRisk && score >= 70) {
    return createReadinessResult('low', score);
  }

  if (!forcedHighRisk && score >= 40) {
    return createReadinessResult('medium', score);
  }

  return createReadinessResult('high', score);
}

function readinessFeedbackVisual(level: ReadinessRiskLevel) {
  if (level === 'high') {
    return {
      accent: '#DC2626',
      soft: '#FEE2E2',
      card: '#FFF7F7',
      text: '#111827',
      muted: '#6B7280',
      icon: 'warning' as const,
      badgeText: '#991B1B',
    };
  }
  if (level === 'medium') {
    return {
      accent: '#D97706',
      soft: '#FEF3C7',
      card: '#FFFFFF',
      text: '#111827',
      muted: '#6B7280',
      icon: 'alert-circle' as const,
      badgeText: '#92400E',
    };
  }
  return {
    accent: '#198754',
    soft: '#E8F5EC',
    card: '#FFFFFF',
    text: '#0F172A',
    muted: '#6B7280',
    icon: 'shield-checkmark' as const,
    badgeText: '#166534',
  };
}

function routeCrashKeywords(route: RouteOption | null, destination: Dest | null) {
  const tollSegments = [
    route?.summary ?? '',
    ...(route?.steps ?? []).slice(0, 16).map((step) => step.instruction),
    destination?.name ?? '',
  ].filter((part) => /\b(tol|toll|ruas tol|gerbang tol|gt\.?|km\s*\d+)\b/i.test(part));
  const source = tollSegments.join(' ');
  if (!source.trim()) return [];
  const normalized = source
    .toLowerCase()
    .replace(/jalan tol|ruas tol|gerbang tol|gt\.?|jalan|jl\.?|toll/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const corridorMatches = normalized.match(/\b(cipularang|padaleunyi|purbaleunyi|japek|cikampek|mbz|jagorawi|soroja|cisumdawu|pasteur|palimanan|pejagan|pemalang|batang|semarang|solo|suramadu|bocimi|borr|jorr|dalkot|dalam kota|bsd|merak|tangerang|serpong|depok|antasari|becakayu|layang)\b/g) ?? [];
  const tokens = normalized
    .split(/\s+/)
    .filter((word) =>
      word.length >= 5 &&
      ![
        'menuju', 'toward', 'right', 'left', 'belok', 'keluar', 'masuk', 'arah',
        'jakarta', 'bandung', 'surabaya', 'indonesia', 'route', 'rute',
      ].includes(word));
  return Array.from(new Set([...corridorMatches, ...tokens])).slice(0, 10);
}

function matchRouteCrash(news: RouteCrashNewsItem[], keywords: string[]) {
  if (keywords.length === 0) return null;
  return news.find((item) => {
    const text = `${item.title} ${item.summary ?? ''}`.toLowerCase();
    const published = item.publishedAt ? new Date(item.publishedAt).getTime() : Date.now();
    const freshEnough = Number.isFinite(published) && Date.now() - published <= CRASH_AHEAD_NEWS_WINDOW_MS;
    if (!freshEnough) return false;
    const hits = keywords.filter((keyword) => text.includes(keyword));
    const hasStrongCorridor = hits.some((keyword) =>
      /^(cipularang|padaleunyi|purbaleunyi|japek|cikampek|mbz|jagorawi|soroja|cisumdawu|pasteur|palimanan|pejagan|pemalang|batang|semarang|solo|suramadu|bocimi|jorr|dalkot|bsd|merak|tangerang|serpong|depok|antasari|becakayu)$/.test(keyword));
    return hasStrongCorridor || hits.length >= 2;
  }) ?? null;
}

async function fetchRouteCrashNews(): Promise<RouteCrashNewsItem[]> {
  const cached = await AsyncStorage.getItem(CRASH_AHEAD_CACHE_KEY).catch(() => null);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.fetchedAt < 6 * 60 * 60 * 1000 && Array.isArray(parsed.items)) {
        return parsed.items;
      }
    } catch {}
  }

  const query = encodeURIComponent('(kecelakaan OR tabrak OR tabrakan OR tewas OR meninggal OR luka OR maut) (tol OR "jalan tol" OR "ruas tol") Indonesia when:30d');
  const url = `https://news.google.com/rss/search?q=${query}&hl=id-ID&gl=ID&ceid=ID:id`;
  const xml = await (await fetch(url)).text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map((match, index) => {
      const body = match[1];
      const title = decodeNewsText(body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
      const summary = decodeNewsText(body.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? '');
      const link = decodeNewsText(body.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
      const pubDate = decodeNewsText(body.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '');
      const published = pubDate ? new Date(pubDate).getTime() : Date.now();
      return {
        id: `${index}-${title}`,
        title,
        summary,
        link,
        publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : undefined,
      };
    })
    .filter((item) => {
      const text = `${item.title} ${item.summary ?? ''}`.toLowerCase();
      const recent = !item.publishedAt || Date.now() - new Date(item.publishedAt).getTime() <= THIRTY_DAYS_MS;
      return recent && /\b(tol|jalan tol|ruas tol|gerbang tol|rest area)\b/.test(text) &&
        /(kecelakaan|tabrak|tabrakan|ditabrak|menabrak|tewas|meninggal|luka|maut)/.test(text);
    })
    .slice(0, 20);
  await AsyncStorage.setItem(CRASH_AHEAD_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), items })).catch(() => {});
  return items;
}

function fmtDist(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

function stepTrafficColor(legDuration: number, legDurationTraffic: number): string {
  if (legDuration === 0) return ROUTE_BLUE;
  const ratio = legDurationTraffic / legDuration;
  if (ratio >= 2.0) return ROUTE_RED;
  if (ratio >= 1.5) return ROUTE_ORANGE;
  if (ratio >= 1.2) return ROUTE_YELLOW;
  return ROUTE_BLUE;
}

function cardinalInstructionRotation(instruction: string | undefined) {
  const text = instruction?.toLowerCase() ?? '';
  if (!/\b(head|continue|go|jalan|arah)\b/.test(text)) return null;
  if (/\b(north[-\s]?east|timur laut)\b/.test(text)) return 45;
  if (/\b(south[-\s]?east|tenggara)\b/.test(text)) return 135;
  if (/\b(south[-\s]?west|barat daya)\b/.test(text)) return -135;
  if (/\b(north[-\s]?west|barat laut)\b/.test(text)) return -45;
  if (/\b(east|timur)\b/.test(text)) return 90;
  if (/\b(south|selatan)\b/.test(text)) return 180;
  if (/\b(west|barat)\b/.test(text)) return -90;
  if (/\b(north|utara)\b/.test(text)) return 0;
  return null;
}

function maneuverIconInfo(m: string | undefined, instruction?: string): { name: string; rotate: number } {
  const cardinalRotation = cardinalInstructionRotation(instruction);
  if (!m) return { name: 'arrow-up', rotate: cardinalRotation ?? 0 };
  const s = m.toLowerCase();
  if (cardinalRotation != null && (s === '' || s === 'straight' || s === 'keep-straight' || s === 'continue')) {
    return { name: 'arrow-up', rotate: cardinalRotation };
  }
  if (s === 'straight' || s === 'keep-straight' || s === 'continue') return { name: 'arrow-up', rotate: 0 };
  if (s === 'turn-sharp-right')  return { name: 'arrow-up', rotate: 135 };
  if (s === 'turn-right' || s === 'ramp-right') return { name: 'arrow-up', rotate: 90 };
  if (s === 'turn-slight-right') return { name: 'arrow-up', rotate: 45 };
  if (s === 'turn-sharp-left')   return { name: 'arrow-up', rotate: -135 };
  if (s === 'turn-left'  || s === 'ramp-left') return { name: 'arrow-up', rotate: -90 };
  if (s === 'turn-slight-left')  return { name: 'arrow-up', rotate: -45 };
  if (s.includes('uturn'))       return { name: 'arrow-up', rotate: 180 };
  if (s.includes('roundabout'))  return { name: 'refresh',   rotate: 0 };
  if (s.includes('merge') || s.includes('fork')) return { name: 'git-merge', rotate: 0 };
  if (s.includes('destination')) return { name: 'flag',      rotate: 0 };
  if (s.includes('ferry'))       return { name: 'boat',      rotate: 0 };
  return { name: 'arrow-up', rotate: 0 };
}

// ─── Types ───────────────────────────────────────────────────────────────────

type LatLng     = { latitude: number; longitude: number };
type Suggestion = { place_id: string; description: string };
type LaneGuidance = { direction: 'left' | 'right' | 'center'; count: number; text: string };

type NavStep = {
  instruction:      string;
  maneuver:         string;
  distanceText:     string;
  distanceValue:    number;
  durationSec:      number;
  durationTrafficS: number;
  endLocation:      LatLng;
  polyline:         LatLng[];
  color:            string;
  laneGuidance:     LaneGuidance | null;
};

function isStraightLikeStep(step: NavStep | undefined) {
  if (!step) return false;
  const maneuver = step.maneuver.toLowerCase();
  const instruction = step.instruction.toLowerCase();
  return (
    maneuver === '' ||
    maneuver === 'straight' ||
    maneuver === 'keep-straight' ||
    maneuver === 'continue' ||
    /^(head|continue|go straight|keep straight)\b/.test(instruction)
  );
}

type RouteOption = {
  id:               string;
  label:            string;
  summary:          string;
  distanceText:     string;
  durationText:     string;
  durationTrafficS: number;
  steps:            NavStep[];
  overviewCoords:   LatLng[];
};

type Dest = LatLng & { name: string };
type RecentDestination = Dest & { id: string; description: string; savedAt: number };
type ReadinessRiskLevel = 'low' | 'medium' | 'high';
type BottomAlertTone = 'red' | 'amber' | 'green' | 'teal';
type BottomAlertType =
  | 'speeding'
  | 'aggressive'
  | 'readinessLow'
  | 'readinessMedium'
  | 'readinessHigh'
  | 'readinessNudge'
  | 'newsUpdate'
  | 'crashAhead';
type ReadinessResult = {
  level: ReadinessRiskLevel;
  score: number;
  title: string;
  message: string;
  nudgeMessage: string;
  intervalMinutes: number;
};
type ReadinessFeedbackState = {
  result: ReadinessResult;
  autoDismiss: boolean;
};
type RouteCrashNewsItem = {
  id: string;
  title: string;
  summary?: string;
  link?: string;
  publishedAt?: string;
};

type HighRiskConfirmation = {
  result: ReadinessResult;
  check: PreDriveCheck;
  dest: Dest;
};

// ─── Dark map style ───────────────────────────────────────────────────────────

const darkMapStyle = [
  { elementType: 'geometry',           stylers: [{ color: '#212121' }] },
  { elementType: 'labels.icon',        stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill',   stylers: [{ color: '#757575' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#212121' }] },
  { featureType: 'road',               elementType: 'geometry', stylers: [{ color: '#2c2c2c' }] },
  { featureType: 'road.arterial',      elementType: 'geometry', stylers: [{ color: '#373737' }] },
  { featureType: 'road.highway',       elementType: 'geometry', stylers: [{ color: '#3c3c3c' }] },
  { featureType: 'water',              elementType: 'geometry', stylers: [{ color: '#000000' }] },
  { featureType: 'poi',                stylers: [{ visibility: 'off' }] },
];

// ─── Main Component ──────────────────────────────────────────────────────────

export default function DriveScreen() {
  const { t }             = useTranslation();
  const { isDark, colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const isLandscape       = width > height;
  useKeepAwake('zen-driving-navigation');

  const user        = useStore((s) => s.user);
  const setUser     = useStore((s) => s.setUser);
  const drive       = useStore((s) => s.drive);
  const updateDrive = useStore((s) => s.updateDrive);
  const resetDrive  = useStore((s) => s.resetDrive);
  const userContacts = useStore((s) => s.emergencyContacts);
  const contacts    = withEmergencyServices(userContacts);
  useGPS();

  const mapRef = useRef<MapView>(null);
  const blinkAnim = useRef(new Animated.Value(1)).current;
  const summaryAnim = useRef(new Animated.Value(0)).current;
  const inlineSafetyProgress = useRef(new Animated.Value(0)).current;

  const [region, setRegion]                   = useState<any>(DEFAULT_REGION);
  const [currentLocation, setCurrentLocation] = useState<LatLng | null>(null);
  const [mapReady, setMapReady]               = useState(false);
  const [isLocating, setIsLocating]           = useState(true);
  const [heading, setHeading]                 = useState(0);
  const [elapsed, setElapsed]                 = useState(0);
  const [showEmergency, setShowEmergency]     = useState(false);
  const [savingDrive, setSavingDrive]         = useState(false);
  const [driveSummary, setDriveSummary]       = useState<{
    points: number;
    duration: number;
    distance: number;
    speedingEvents: number;
    aggressiveEvents: number;
  } | null>(null);
  const [alertOverlay, setAlertOverlay]       = useState<{
    visible: boolean; message: string; type: 'speeding' | 'aggressive' | null;
  }>({ visible: false, message: '', type: null });
  const [inlineSafetyAlert, setInlineSafetyAlert] = useState<{
    visible: boolean;
    type: BottomAlertType;
    title: string;
    message: string;
    tone: BottomAlertTone;
    icon: any;
    score?: number;
  } | null>(null);
  const [manualSafetyAlert, setManualSafetyAlert] = useState<{
    visible: boolean;
    type: AlertType;
    currentValue: number;
    limitValue: number;
  } | null>(null);
  const [personalizedSafetyAlert, setPersonalizedSafetyAlert] = useState<{
    visible: boolean;
    type: AlertType;
    currentValue: number;
    limitValue: number;
  } | null>(null);

  const timerRef          = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevSpeedingRef   = useRef(0);
  const prevAggressiveRef = useRef(0);
  const fatiguePromptedRef = useRef(false);
  const headingRef        = useRef(0);
  const hasHeadingRef     = useRef(false);
  const headingSub        = useRef<Location.LocationSubscription | null>(null);
  const dndPromptedRef    = useRef(false);
  const dndEnabledByZenRef = useRef(false);

  // Navigation state
  const [searchQuery, setSearchQuery]       = useState('');
  const [suggestions, setSuggestions]       = useState<Suggestion[]>([]);
  const [recentDestinations, setRecentDestinations] = useState<RecentDestination[]>([]);
  const [searchLoading, setSearchLoading]   = useState(false);
  const [destination, setDestination]       = useState<Dest | null>(null);
  const [showSearch, setShowSearch]         = useState(false);
  const [pendingDestination, setPendingDestination] = useState<Dest | null>(null);
  const [showReadinessCheck, setShowReadinessCheck] = useState(false);
  const [readinessCheck, setReadinessCheck] = useState<{
    kssScore: number | null;
    tiredLevel: 'energetic' | 'normal' | 'tired' | null;
    emotionLevel: 'calm' | 'uneasy' | 'stressed' | null;
    phoneFocus: 'away' | 'reminder' | 'distracted' | null;
  }>({
    kssScore: null,
    tiredLevel: null,
    emotionLevel: null,
    phoneFocus: null,
  });
  const [highRiskConfirmation, setHighRiskConfirmation] = useState<HighRiskConfirmation | null>(null);
  const [readinessResult, setReadinessResult] = useState<ReadinessResult | null>(null);
  const [readinessFeedback, setReadinessFeedback] = useState<ReadinessFeedbackState | null>(null);
  const [isRerouting, setIsRerouting]       = useState(false);
  const [cameraLocked, setCameraLocked]     = useState(true);
  const [floatingMode, setFloatingMode]     = useState(false);
  const [navMarkerHeading, setNavMarkerHeading] = useState(0);

  // Routes
  const [routes, setRoutes]               = useState<RouteOption[]>([]);
  const [activeRouteIdx, setActiveRouteIdx] = useState(0);
  const [showAltRoutes, setShowAltRoutes] = useState(false);

  // Progress
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [passedPtIdx, setPassedPtIdx]       = useState(0);

  // Refs
  const destRef         = useRef<Dest | null>(null);
  const routesRef       = useRef<RouteOption[]>([]);
  const activeIdxRef    = useRef(0);
  const isReroutingRef  = useRef(false);
  const floatingModeRef = useRef(false);
  const stepIdxRef      = useRef(0);
  const passedPtRef     = useRef(0);
  const cameraLockedRef = useRef(true);
  const locRef          = useRef<LatLng | null>(null);
  const prevLocRef      = useRef<LatLng | null>(null);
  const searchDebounce  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rerouteTimeout  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const relockTimeout   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCameraMoveAtRef = useRef(0);
  const lastCameraHeadingRef = useRef(0);
  const lastRerouteAtRef = useRef(0);
  const offRouteSinceRef = useRef<number | null>(null);
  const offRouteTicksRef = useRef(0);
  const hasCameraHeadingRef = useRef(false);
  const driveSpeedRef = useRef(0);
  const lastPipAtRef = useRef(0);
  const saveInFlightRef = useRef(false);
  const lastSafetyModalAtRef = useRef(0);
  const lastDrowsyAlertAtRef = useRef(0);
  const lastEmotionalAlertAtRef = useRef(0);
  const phoneFocusMovingSinceRef = useRef<number | null>(null);
  const phoneFocusNotificationSentRef = useRef(false);
  const notificationPermissionAskedRef = useRef(false);
  const routeWarmupUntilRef = useRef(0);
  const lastSosTapRef = useRef(0);
  const sosTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressPipUntilRef = useRef(0);
  const overspeedSoundActiveRef = useRef(false);
  const aggressiveSoundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inlineAlertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inlineAlertRepeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readinessNudgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readinessDowngradeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readinessFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readinessResultRef = useRef<ReadinessResult | null>(null);
  const crashAheadCheckedRouteRef = useRef('');
  const manualOverspeedUntilRef = useRef(0);
  const manualOverspeedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualOverspeedTokenRef = useRef(0);
  const lastManualOverspeedTriggerAtRef = useRef(0);
  const inlineAlertGenerationRef = useRef(0);
  const pipReenableTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapReadyRef = useRef(false);
  const pendingMapCenterRef = useRef<LatLng | null>(null);
  const driveActiveRef = useRef(false);

  useEffect(() => { destRef.current         = destination;    }, [destination]);
  useEffect(() => { routesRef.current       = routes;         }, [routes]);
  useEffect(() => { activeIdxRef.current    = activeRouteIdx; }, [activeRouteIdx]);
  useEffect(() => { isReroutingRef.current  = isRerouting;    }, [isRerouting]);
  useEffect(() => { floatingModeRef.current = floatingMode;   }, [floatingMode]);
  useEffect(() => { stepIdxRef.current      = currentStepIdx; }, [currentStepIdx]);
  useEffect(() => { passedPtRef.current     = passedPtIdx;    }, [passedPtIdx]);
  useEffect(() => { cameraLockedRef.current = cameraLocked;   }, [cameraLocked]);
  useEffect(() => { driveSpeedRef.current   = drive.currentSpeed; }, [drive.currentSpeed]);
  useEffect(() => { driveActiveRef.current  = drive.isActive; }, [drive.isActive]);
  useEffect(() => { readinessResultRef.current = readinessResult; }, [readinessResult]);
  const suppressPictureInPicture = (durationMs = 5000) => {
    suppressPipUntilRef.current = Date.now() + durationMs;
    if (Platform.OS === 'android') {
      ZenDnd?.setAutoPictureInPicture?.(false).catch(() => {});
      ZenDnd?.suppressAutoPictureInPicture?.(durationMs).catch(() => {});
      if (pipReenableTimerRef.current) clearTimeout(pipReenableTimerRef.current);
      pipReenableTimerRef.current = setTimeout(() => {
        pipReenableTimerRef.current = null;
        if (destRef.current && driveActiveRef.current && !showSearch && !showReadinessCheck) {
          ZenDnd?.setAutoPictureInPicture?.(true).catch(() => {});
        }
      }, durationMs);
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'android' || !ZenDnd?.setAutoPictureInPicture) return;
    const enabled = !!destination && drive.isActive && !showSearch && !showReadinessCheck;
    ZenDnd.setAutoPictureInPicture(enabled).catch(() => {});
    return () => {
      ZenDnd?.setAutoPictureInPicture?.(false).catch(() => {});
    };
  }, [destination, drive.isActive, showSearch, showReadinessCheck]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(RECENT_DESTINATIONS_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentDestinations(parsed.slice(0, 8));
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!driveSummary) return;
    summaryAnim.setValue(0);
    Animated.spring(summaryAnim, {
      toValue: 1,
      useNativeDriver: true,
      friction: 7,
      tension: 70,
    }).start();
  }, [driveSummary, summaryAnim]);

  const startAlertSound = (type: 'overspeeding' | 'aggressive', loop = true) => {
    if (Platform.OS === 'android') {
      const fallback = () => {
        if (!loop && ZenDnd?.playSafetyAlertOnce) {
          ZenDnd.playSafetyAlertOnce().catch(() => {});
          return;
        }
        ZenDnd?.playSafetyAlert().catch(() => {});
      };
      if (ZenDnd?.playDrivingVoiceAlert) {
        ZenDnd.playDrivingVoiceAlert(type, i18n.language, loop)
          .then((ok) => { if (!ok) fallback(); })
          .catch(fallback);
        return;
      }
      fallback();
    }
  };

  const stopAlertSound = () => {
    if (Platform.OS === 'android') {
      ZenDnd?.stopSafetyAlert().catch(() => {});
    }
  };

  const stopDrivingAlertSound = () => {
    inlineAlertGenerationRef.current += 1;
    manualOverspeedTokenRef.current += 1;
    overspeedSoundActiveRef.current = false;
    manualOverspeedUntilRef.current = 0;
    if (manualOverspeedTimerRef.current) {
      clearTimeout(manualOverspeedTimerRef.current);
      manualOverspeedTimerRef.current = null;
    }
    if (aggressiveSoundTimerRef.current) {
      clearTimeout(aggressiveSoundTimerRef.current);
      aggressiveSoundTimerRef.current = null;
    }
    if (inlineAlertRepeatTimerRef.current) {
      clearTimeout(inlineAlertRepeatTimerRef.current);
      inlineAlertRepeatTimerRef.current = null;
    }
    if (readinessNudgeTimerRef.current) {
      clearTimeout(readinessNudgeTimerRef.current);
      readinessNudgeTimerRef.current = null;
    }
    if (readinessDowngradeTimerRef.current) {
      clearTimeout(readinessDowngradeTimerRef.current);
      readinessDowngradeTimerRef.current = null;
    }
    if (readinessFeedbackTimerRef.current) {
      clearTimeout(readinessFeedbackTimerRef.current);
      readinessFeedbackTimerRef.current = null;
    }
    readinessResultRef.current = null;
    stopAlertSound();
    setInlineSafetyAlert(null);
    setReadinessFeedback(null);
  };

  const shouldRepeatOverspeedAlert = () =>
    !!destRef.current &&
    driveActiveRef.current &&
    overspeedSoundActiveRef.current &&
    (driveSpeedRef.current > 100 || Date.now() < manualOverspeedUntilRef.current);

  const clearInlineAlertTimers = () => {
    inlineAlertGenerationRef.current += 1;
    inlineSafetyProgress.stopAnimation();
    if (inlineAlertTimerRef.current) {
      clearTimeout(inlineAlertTimerRef.current);
      inlineAlertTimerRef.current = null;
    }
    if (inlineAlertRepeatTimerRef.current) {
      clearTimeout(inlineAlertRepeatTimerRef.current);
      inlineAlertRepeatTimerRef.current = null;
    }
  };

  const scheduleOverspeedAlertRepeat = () => {
    if (!shouldRepeatOverspeedAlert()) return;
    const generation = inlineAlertGenerationRef.current;
    if (inlineAlertRepeatTimerRef.current) clearTimeout(inlineAlertRepeatTimerRef.current);
    inlineAlertRepeatTimerRef.current = setTimeout(() => {
      if (generation !== inlineAlertGenerationRef.current) return;
      inlineAlertRepeatTimerRef.current = null;
      if (shouldRepeatOverspeedAlert()) showInlineSafetyAlert('speeding');
    }, 5000);
  };

  const showInlineSafetyAlert = (type: 'speeding' | 'aggressive') => {
    if (!destRef.current || !driveActiveRef.current) return;
    clearInlineAlertTimers();
    const generation = inlineAlertGenerationRef.current;
    inlineSafetyProgress.setValue(1);
    Animated.timing(inlineSafetyProgress, {
      toValue: 0,
      duration: 5000,
      useNativeDriver: true,
    }).start();
    setInlineSafetyAlert({
      visible: true,
      type,
      tone: type === 'speeding' ? 'red' : 'amber',
      icon: type === 'speeding' ? 'speedometer' : 'warning',
      title: type === 'speeding' ? t('alertOverspeedTitle') : t('alertAggressiveTitle'),
      message: type === 'speeding' ? t('overspeedSmallMessage') : t('aggressiveSmallMessage'),
    });
    inlineAlertTimerRef.current = setTimeout(() => {
      if (generation !== inlineAlertGenerationRef.current) return;
      setInlineSafetyAlert(null);
      inlineAlertTimerRef.current = null;
      if (type === 'speeding') scheduleOverspeedAlertRepeat();
    }, 5000);
  };

  const dismissInlineSafetyAlert = () => {
    const wasSpeeding = inlineSafetyAlert?.type === 'speeding';
    clearInlineAlertTimers();
    setInlineSafetyAlert(null);
    if (wasSpeeding) scheduleOverspeedAlertRepeat();
  };

  const cancelManualOverspeedDemo = () => {
    manualOverspeedTokenRef.current += 1;
    manualOverspeedUntilRef.current = 0;
    if (manualOverspeedTimerRef.current) {
      clearTimeout(manualOverspeedTimerRef.current);
      manualOverspeedTimerRef.current = null;
    }
    if (driveSpeedRef.current <= 100) {
      overspeedSoundActiveRef.current = false;
      clearInlineAlertTimers();
      setInlineSafetyAlert((current) => current?.type === 'speeding' ? null : current);
      stopAlertSound();
    }
  };

  const showBottomInfoAlert = (
    alert: Omit<NonNullable<typeof inlineSafetyAlert>, 'visible'>,
    durationMs: number | null = 5000,
  ) => {
    if (inlineSafetyAlert?.type === 'speeding' || inlineSafetyAlert?.type === 'aggressive') return;
    clearInlineAlertTimers();
    inlineSafetyProgress.setValue(1);
    setInlineSafetyAlert({ visible: true, ...alert });
    if (durationMs !== null) {
      Animated.timing(inlineSafetyProgress, {
        toValue: 0,
        duration: durationMs,
        useNativeDriver: true,
      }).start();
      inlineAlertTimerRef.current = setTimeout(() => {
        setInlineSafetyAlert((current) => current?.type === alert.type ? null : current);
        inlineAlertTimerRef.current = null;
      }, durationMs);
    }
  };

  const readinessTone = (level: ReadinessRiskLevel): BottomAlertTone =>
    level === 'low' ? 'green' : level === 'medium' ? 'amber' : 'red';

  const dismissReadinessFeedback = () => {
    if (readinessFeedbackTimerRef.current) {
      clearTimeout(readinessFeedbackTimerRef.current);
      readinessFeedbackTimerRef.current = null;
    }
    setReadinessFeedback(null);
  };

  const showReadinessResultAlert = (result: ReadinessResult) => {
    dismissReadinessFeedback();
    const autoDismiss = result.level !== 'high';
    setReadinessFeedback({ result, autoDismiss });
    if (autoDismiss) {
      readinessFeedbackTimerRef.current = setTimeout(() => {
        setReadinessFeedback((current) => current?.result === result ? null : current);
        readinessFeedbackTimerRef.current = null;
      }, 5000);
    }
  };

  const showReadinessNudge = (result: ReadinessResult) => {
    showBottomInfoAlert({
      type: 'readinessNudge',
      tone: readinessTone(result.level),
      icon: result.level === 'low' ? 'shield-checkmark' : result.level === 'medium' ? 'eye' : 'warning',
      title: shouldUseIndonesian() ? 'Pengingat fokus' : 'Focus reminder',
      message: result.nudgeMessage,
      score: result.score,
    }, 5000);
  };

  const downgradeReadinessResult = (result: ReadinessResult) => {
    if (result.level === 'low') return createReadinessResult('medium', Math.min(result.score, 69));
    if (result.level === 'medium') return createReadinessResult('high', Math.min(result.score, 39));
    return result;
  };

  const scheduleReadinessNudges = (result: ReadinessResult) => {
    if (readinessNudgeTimerRef.current) clearTimeout(readinessNudgeTimerRef.current);
    readinessNudgeTimerRef.current = setTimeout(() => {
      readinessNudgeTimerRef.current = null;
      const current = readinessResultRef.current ?? result;
      if (driveActiveRef.current && destRef.current) showReadinessNudge(current);
      if (driveActiveRef.current && destRef.current) scheduleReadinessNudges(current);
    }, result.intervalMinutes * 60 * 1000);
  };

  const scheduleReadinessDowngrade = (result: ReadinessResult) => {
    if (readinessDowngradeTimerRef.current) clearTimeout(readinessDowngradeTimerRef.current);
    if (result.level === 'high') {
      readinessDowngradeTimerRef.current = null;
      return;
    }
    readinessDowngradeTimerRef.current = setTimeout(() => {
      readinessDowngradeTimerRef.current = null;
      if (!driveActiveRef.current || !destRef.current) return;
      const current = readinessResultRef.current ?? result;
      const next = downgradeReadinessResult(current);
      if (next.level === current.level) return;
      readinessResultRef.current = next;
      setReadinessResult(next);
      showReadinessNudge(next);
      scheduleReadinessNudges(next);
      scheduleReadinessDowngrade(next);
    }, 2 * 60 * 60 * 1000);
  };

  const activateReadinessResult = (result: ReadinessResult) => {
    readinessResultRef.current = result;
    setReadinessResult(result);
    scheduleReadinessNudges(result);
    scheduleReadinessDowngrade(result);
  };

  const triggerVoiceSoundTest = () => {
    Vibration.vibrate(90);
    startAlertSound('overspeeding', false);
  };

  const ensureNotificationPermission = async () => {
    if (Platform.OS !== 'android' || Number(Platform.Version) < 33 || notificationPermissionAskedRef.current) return;
    notificationPermissionAskedRef.current = true;
    try {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    } catch {}
  };

  const showFamilyDrivingReminder = async () => {
    if (Platform.OS !== 'android' || !ZenDnd?.showFamilyDrivingReminder) return;
    await ensureNotificationPermission();
    ZenDnd.showFamilyDrivingReminder(shouldUseIndonesian() ? 'id' : 'en').catch(() => {});
  };

  const showVehicleMaintenanceReminder = async (vehicleName: string, detail: string) => {
    if (Platform.OS !== 'android' || !ZenDnd?.showVehicleMaintenanceReminder) return;
    await ensureNotificationPermission();
    ZenDnd.showVehicleMaintenanceReminder(shouldUseIndonesian() ? 'id' : 'en', vehicleName, detail).catch(() => {});
  };

  const disableZenDnd = async () => {
    if (Platform.OS !== 'android' || !dndEnabledByZenRef.current) return;
    try {
      await ZenDnd?.setDndEnabled(false);
    } catch {}
    dndEnabledByZenRef.current = false;
  };

  useEffect(() => {
    if (!user?.dndEnabled || dndPromptedRef.current) return;
    dndPromptedRef.current = true;
    if (Platform.OS === 'android') {
      ZenDnd?.hasPolicyAccess()
        .then(async (hasAccess) => {
          if (!hasAccess) {
            ZenDnd.openPolicyAccessSettings();
            return false;
          }
          const enabled = await ZenDnd.setDndEnabled(true);
          dndEnabledByZenRef.current = !!enabled;
          return enabled;
        })
        .catch(() => Linking.openSettings());
    }
  }, [user?.dndEnabled]);

  useEffect(() => {
  if (destination && currentLocation) {
    fetchRoutesFrom(destination, currentLocation);
  }
}, [i18n.language]);

  const activeRoute = routes[activeRouteIdx] ?? null;
  const activeSteps = activeRoute?.steps ?? [];
  const finalRoutePoint = activeRoute?.overviewCoords?.[activeRoute.overviewCoords.length - 1] ?? null;
  const distanceToDestination = currentLocation && finalRoutePoint ? distM(currentLocation, finalRoutePoint) : null;
  const hasArrived = distanceToDestination != null && distanceToDestination <= 35;
  const displayStepIdx = hasArrived ? currentStepIdx : Math.min(currentStepIdx, Math.max(0, activeSteps.length - 1));
  const currentStep = activeSteps[displayStepIdx];
  const nextStep    = activeSteps[displayStepIdx + 1];
  const currentProgress = currentStep && currentLocation
    ? stepProgressFromLocation(currentLocation, currentStep)
    : null;
  const distToStep  = currentProgress?.remainingDistance ?? (currentStep && currentLocation
    ? distM(currentLocation, currentStep.endLocation) : null);
  const distToStepTxt = distToStep != null ? fmtDist(distToStep) : (currentStep?.distanceText ?? '');
  const liveRemaining = activeRoute
    ? remainingRouteStats(activeRoute, displayStepIdx, currentLocation)
    : null;
  const remainingEtaTxt = liveRemaining && liveRemaining.durationSec > 0
    ? formatRemainingEta(liveRemaining.durationSec)
    : (activeRoute?.durationText ?? null);
  const arrivalTimeTxt = liveRemaining && liveRemaining.durationSec > 0
    ? formatArrivalTime(liveRemaining.durationSec)
    : null;

  useEffect(() => {
    if (!destination || !activeRoute?.overviewCoords?.length) return;
    const routeKey = `${destination.name}|${activeRoute.summary}|${activeRoute.distanceText}`;
    if (crashAheadCheckedRouteRef.current === routeKey) return;
    crashAheadCheckedRouteRef.current = routeKey;
    let mounted = true;
    fetchRouteCrashNews()
      .then((items) => {
        if (!mounted) return;
        const match = matchRouteCrash(items, routeCrashKeywords(activeRoute, destination));
        if (!match) return;
        showBottomInfoAlert({
          type: 'crashAhead',
          tone: 'red',
          icon: 'car-sport',
          title: shouldUseIndonesian() ? 'Ada laporan kecelakaan di rute' : 'Crash report on your route',
          message: shouldUseIndonesian()
            ? `Berita terbaru menyebut kecelakaan di ruas yang mirip rute ini: ${match.title}`
            : `Recent news mentions a crash on a similar route segment: ${match.title}`,
        }, 6500);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [destination?.name, activeRoute?.summary, activeRoute?.distanceText]);

  const focusMapOnLocation = (coords: LatLng, animated = true) => {
    setCurrentLocation(coords);
    locRef.current = coords;
    setRegion({ ...coords, latitudeDelta: 0.005, longitudeDelta: 0.005 });

    if (!mapReadyRef.current) {
      pendingMapCenterRef.current = coords;
      return;
    }

    mapRef.current?.animateCamera(
      { center: coords, zoom: 17, pitch: 0, heading: 0 },
      { duration: animated ? 500 : 0 },
    );
  };

  const closeSearchPanel = () => {
    Keyboard.dismiss();
    setShowSearch(false);
    setSuggestions([]);
    setSearchLoading(false);
  };

  // ── Mount ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    ScreenOrientation.unlockAsync();
    let mounted = true;

    const resolveInitialLocation = async () => {
      setIsLocating(true);
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!mounted || permission.status !== 'granted') return;

        const lastKnown = await Location.getLastKnownPositionAsync({
          maxAge: 90 * 1000,
          requiredAccuracy: 150,
        });
        if (mounted && lastKnown?.coords) {
          focusMapOnLocation({
            latitude: lastKnown.coords.latitude,
            longitude: lastKnown.coords.longitude,
          }, false);
        }

        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!mounted) return;
        focusMapOnLocation({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });
      } catch {
        // Keep the fallback map visible; GPS can still update after the drive starts.
      } finally {
        if (mounted) setIsLocating(false);
      }
    };

    resolveInitialLocation();

    Location.watchHeadingAsync((h) => {
      if (destRef.current || driveSpeedRef.current >= 5) return;
      const hdg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
      if (hdg < 0 || !Number.isFinite(hdg)) return;
      const smoothed = hasHeadingRef.current ? smoothHeading(headingRef.current, hdg) : hdg;
      hasHeadingRef.current = true;
      headingRef.current = smoothed;
      setHeading(smoothed);
    }).then((sub) => { headingSub.current = sub; });

    return () => {
      mounted = false;
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      if (timerRef.current)       clearInterval(timerRef.current);
      if (rerouteTimeout.current) clearTimeout(rerouteTimeout.current);
      if (relockTimeout.current)  clearTimeout(relockTimeout.current);
      if (sosTapTimerRef.current) clearTimeout(sosTapTimerRef.current);
      if (aggressiveSoundTimerRef.current) clearTimeout(aggressiveSoundTimerRef.current);
      if (inlineAlertTimerRef.current) clearTimeout(inlineAlertTimerRef.current);
      if (inlineAlertRepeatTimerRef.current) clearTimeout(inlineAlertRepeatTimerRef.current);
      if (manualOverspeedTimerRef.current) clearTimeout(manualOverspeedTimerRef.current);
      if (pipReenableTimerRef.current) clearTimeout(pipReenableTimerRef.current);
      headingSub.current?.remove();
      stopDrivingAlertSound();
      disableZenDnd();
    };
  }, []);

  const requestReroute = () => {
    const loc = locRef.current;
    const dst = destRef.current;
    if (!loc || !dst || isReroutingRef.current) return;
    if (Date.now() - lastRerouteAtRef.current < REROUTE_MIN_INTERVAL_MS) return;

    if (rerouteTimeout.current) clearTimeout(rerouteTimeout.current);
    setIsRerouting(true);
    isReroutingRef.current = true;
    rerouteTimeout.current = setTimeout(() => {
      const freshLoc = locRef.current;
      const freshDest = destRef.current;
      if (!freshLoc || !freshDest) {
        setIsRerouting(false);
        isReroutingRef.current = false;
        return;
      }
      lastRerouteAtRef.current = Date.now();
      fetchRoutesFrom(freshDest, freshLoc);
    }, REROUTE_DEBOUNCE_MS);
  };

  const enterFloatingNavigation = async (force = false) => {
    if (Platform.OS !== 'android' || !destRef.current || !ZenDnd?.enterPictureInPicture) return false;
    if (!force && Date.now() < suppressPipUntilRef.current) return false;
    if (!force && Date.now() - lastPipAtRef.current < 1200) return true;
    lastPipAtRef.current = Date.now();
    setFloatingMode(true);
    floatingModeRef.current = true;
    const route = routesRef.current[activeIdxRef.current];
    const loc = locRef.current;
    if (route?.overviewCoords?.length && loc) {
      const { closestIdx } = closestPointIndex(loc, route.overviewCoords);
      const previewCoords = [
        loc,
        ...route.overviewCoords.slice(closestIdx, Math.min(route.overviewCoords.length, closestIdx + 80)),
      ];
      const floatingCardPadding = Math.max(180, Math.round(width * 0.44));
      mapRef.current?.fitToCoordinates(previewCoords, {
        edgePadding: { top: 64, right: 24, bottom: 48, left: floatingCardPadding },
        animated: false,
      });
    }
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => setTimeout(resolve, 90));
      });
      const entered = await ZenDnd.enterPictureInPicture();
      if (!entered) {
        setFloatingMode(false);
        floatingModeRef.current = false;
      }
      return entered;
    } catch {
      setFloatingMode(false);
      floatingModeRef.current = false;
      return false;
    }
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (inlineSafetyAlert?.visible) {
        dismissInlineSafetyAlert();
        return true;
      }
      if (showEmergency) {
        setShowEmergency(false);
        return true;
      }
      if (driveSummary) {
        closeDriveSummary();
        return true;
      }
      if (showAltRoutes) {
        setShowAltRoutes(false);
        return true;
      }
      if (highRiskConfirmation) {
        setHighRiskConfirmation(null);
        return true;
      }
      if (showSearch) {
        closeSearchPanel();
        return true;
      }
      if (showReadinessCheck) {
        setShowReadinessCheck(false);
        setPendingDestination(null);
        return true;
      }
      if (!destRef.current) return false;
      enterFloatingNavigation(true);
      return true;
    });
    return () => sub.remove();
  }, [inlineSafetyAlert?.visible, showEmergency, driveSummary, showAltRoutes, highRiskConfirmation, showSearch, showReadinessCheck]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        suppressPictureInPicture();
        setFloatingMode(false);
        floatingModeRef.current = false;
        return;
      }
      if (state !== 'background') return;
      if (!driveActiveRef.current || Date.now() < suppressPipUntilRef.current) return;
      if (destRef.current) enterFloatingNavigation(false);
    });
    return () => sub.remove();
  }, []);

  // ── GPS tick ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (drive.route.length === 0) return;
    const last   = drive.route[drive.route.length - 1];
    const coords: LatLng = { latitude: last.latitude, longitude: last.longitude };
    const prevCoords = locRef.current ?? prevLocRef.current;
    const movedDistance = prevCoords ? distM(prevCoords, coords) : 0;
    const movementBearing = prevCoords && movedDistance > GPS_HEADING_MIN_MOVE_M ? getBearing(prevCoords, coords) : null;
    if (movementBearing != null) {
      const smoothed = hasHeadingRef.current ? smoothHeading(headingRef.current, movementBearing) : movementBearing;
      hasHeadingRef.current = true;
      headingRef.current = smoothed;
      setHeading(smoothed);
    }
    setCurrentLocation(coords);
    locRef.current = coords;
    prevLocRef.current = coords;

    const movingInFloatingNav = floatingModeRef.current &&
      (!!destRef.current || AppState.currentState !== 'active') &&
      (driveSpeedRef.current >= 5 || movedDistance >= 12);
    if (movingInFloatingNav) {
      const now = Date.now();
      phoneFocusMovingSinceRef.current ??= now;
      if (!phoneFocusNotificationSentRef.current && now - phoneFocusMovingSinceRef.current >= 30 * 1000) {
        phoneFocusNotificationSentRef.current = true;
        showFamilyDrivingReminder();
      }
    } else if (!floatingModeRef.current) {
      phoneFocusMovingSinceRef.current = null;
      phoneFocusNotificationSentRef.current = false;
    }

    const rts   = routesRef.current;
    const aIdx  = activeIdxRef.current;
    const route = rts[aIdx];
    const steps = route?.steps ?? [];
    const sIdx  = stepIdxRef.current;
    const step  = steps[sIdx];
    let currentRouteClosestIdx = passedPtRef.current;
    let routeNeedsReroute = false;
    const routeWarmingUp = Date.now() < routeWarmupUntilRef.current;

    if (route?.overviewCoords?.length) {
      const { closestIdx, distance: closestRouteDistance } = closestPointIndex(coords, route.overviewCoords);
      const forwardStart = Math.max(0, Math.min(passedPtRef.current, route.overviewCoords.length - 1));
      const remainingRoute = route.overviewCoords.slice(forwardStart);
      const offRouteDistance = distToPolyline(coords, remainingRoute.length > 1 ? remainingRoute : route.overviewCoords);
      const expectedBearing = navigationBearing(route, step, Math.max(passedPtRef.current, closestIdx), coords);
      const mismatch = movementBearing == null ? 0 : headingDelta(movementBearing, expectedBearing);
      const stepProgress = step ? stepProgressFromLocation(coords, step) : null;
      const nearManeuver = stepProgress
        ? stepProgress.remainingDistance < 80 || stepProgress.closestIdx >= Math.max(0, step.polyline.length - 4)
        : true;
      const progressMovedBehind = closestIdx + 6 < passedPtRef.current;
      const wrongTurn = movementBearing != null &&
        movedDistance > 7 &&
        mismatch > WRONG_TURN_HEADING_DEG &&
        (offRouteDistance > WRONG_TURN_THRESHOLD_M ||
          closestRouteDistance > WRONG_TURN_THRESHOLD_M ||
          (nearManeuver && offRouteDistance > WRONG_TURN_THRESHOLD_M * 0.75) ||
          (progressMovedBehind && offRouteDistance > WRONG_TURN_THRESHOLD_M * 0.75));
      const wrongDirection = movementBearing != null &&
        movedDistance > 7 &&
        driveSpeedRef.current >= WRONG_DIRECTION_MIN_SPEED_KMH &&
        mismatch > WRONG_DIRECTION_HEADING_DEG &&
        !nearManeuver &&
        closestRouteDistance <= REROUTE_THRESHOLD_M &&
        offRouteDistance <= REROUTE_THRESHOLD_M + 8;

      const possibleOffRoute = !routeWarmingUp && (offRouteDistance > REROUTE_THRESHOLD_M || wrongTurn || wrongDirection);
      if (possibleOffRoute) {
        const now = Date.now();
        offRouteSinceRef.current ??= now;
        offRouteTicksRef.current += 1;
        routeNeedsReroute =
          offRouteTicksRef.current >= REROUTE_CONFIRM_TICKS &&
          now - offRouteSinceRef.current >= REROUTE_CONFIRM_MS;
      } else {
        offRouteSinceRef.current = null;
        offRouteTicksRef.current = 0;
        routeNeedsReroute = false;
      }
      currentRouteClosestIdx = Math.max(passedPtRef.current, closestIdx);

      if (routeNeedsReroute) {
        if (!isReroutingRef.current) requestReroute();
      } else {
        passedPtRef.current = currentRouteClosestIdx;
        setPassedPtIdx(currentRouteClosestIdx);
      }
    }

    const stepProgress = step ? stepProgressFromLocation(coords, step) : null;
    const reachedStepEnd = !routeWarmingUp && !routeNeedsReroute
      ? (stepProgress
        ? stepProgress.remainingDistance <= STEP_ADVANCE_M ||
          (stepProgress.closestIdx >= Math.max(0, step.polyline.length - 2) &&
            distM(coords, step.endLocation) <= STEP_ADVANCE_M + 4)
        : step ? distM(coords, step.endLocation) < STEP_ADVANCE_M : false)
      : false;

    if (step && reachedStepEnd && sIdx < steps.length - 1) {
      const next = sIdx + 1;
      stepIdxRef.current = next;
      setCurrentStepIdx(next);
    }

    if (!cameraLockedRef.current) return;
    const now = Date.now();
    if (now - lastCameraMoveAtRef.current < 900) return;
    lastCameraMoveAtRef.current = now;
    const navigating = !!destRef.current && !!route;
    const targetHeading = navigating && route
      ? navigationBearing(route, step, currentRouteClosestIdx, coords)
      : headingRef.current;
    const cameraHeading = navigating
      ? (hasCameraHeadingRef.current ? smoothHeading(lastCameraHeadingRef.current, targetHeading || 0) : (targetHeading || 0))
      : 0;
    hasCameraHeadingRef.current = navigating;
    lastCameraHeadingRef.current = cameraHeading;
    if (navigating) setNavMarkerHeading(cameraHeading);
    const lookahead = floatingModeRef.current ? 28 : isLandscape ? NAV_LOOKAHEAD_LS_M : NAV_LOOKAHEAD_M;
    const cameraCenter = navigating
      ? offsetCoordinate(coords, cameraHeading, lookahead)
      : coords;
    mapRef.current?.animateCamera(
      {
        center: cameraCenter,
        heading: navigating ? cameraHeading : 0,
        pitch: navigating ? (floatingModeRef.current ? 25 : NAV_FOLLOW_PITCH) : 0,
        zoom: navigating ? (floatingModeRef.current ? 15.8 : NAV_FOLLOW_ZOOM) : 17,
      },
      { duration: 700 },
    );
  }, [drive.route.length, isLandscape]);

  // ── Alerts ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (drive.speedingEvents > prevSpeedingRef.current) {
      prevSpeedingRef.current = drive.speedingEvents;
      overspeedSoundActiveRef.current = true;
      startAlertSound('overspeeding', true);
      showInlineSafetyAlert('speeding');
    }
  }, [drive.speedingEvents]);

  useEffect(() => {
    if (drive.aggressiveEvents > prevAggressiveRef.current) {
      prevAggressiveRef.current = drive.aggressiveEvents;
      startAlertSound('aggressive', false);
      showInlineSafetyAlert('aggressive');
      if (aggressiveSoundTimerRef.current) clearTimeout(aggressiveSoundTimerRef.current);
      aggressiveSoundTimerRef.current = setTimeout(() => {
        if (!overspeedSoundActiveRef.current) stopAlertSound();
      }, 4500);
    }
  }, [drive.aggressiveEvents]);

  useEffect(() => {
    const manualOverspeedActive = Date.now() < manualOverspeedUntilRef.current;
    if (overspeedSoundActiveRef.current && drive.currentSpeed <= 100 && !manualOverspeedActive) {
      overspeedSoundActiveRef.current = false;
      manualOverspeedUntilRef.current = 0;
      if (manualOverspeedTimerRef.current) {
        clearTimeout(manualOverspeedTimerRef.current);
        manualOverspeedTimerRef.current = null;
      }
      clearInlineAlertTimers();
      stopAlertSound();
      if (inlineSafetyAlert?.type === 'speeding') setInlineSafetyAlert(null);
    }
  }, [drive.currentSpeed, inlineSafetyAlert?.type]);

  useEffect(() => {
    if (showSearch || !destination) cancelManualOverspeedDemo();
  }, [showSearch, destination?.name]);

  useEffect(() => {
    if (!drive.isActive || !drive.startTime) return;
    if (drive.speedingEvents + drive.aggressiveEvents > 0) return;
    const nextScore = Math.max(0, Math.round((elapsed / 60) * 1.5));
    if (nextScore !== drive.score) updateDrive({ score: nextScore });
  }, [drive.isActive, drive.startTime, drive.speedingEvents, drive.aggressiveEvents, elapsed, drive.score, updateDrive]);

  useEffect(() => {
    return;
  }, [elapsed, manualSafetyAlert?.visible, personalizedSafetyAlert?.visible, alertOverlay.visible]);

  const triggerAlert = (message: string, type: 'speeding' | 'aggressive') => {
    Vibration.vibrate([0, 500, 200, 500, 200, 500]);
    const isAggressive = type === 'aggressive';
    startAlertSound(isAggressive ? 'aggressive' : 'overspeeding', !isAggressive);
    blinkAnim.setValue(1);
    Animated.loop(
      Animated.sequence([
        Animated.timing(blinkAnim, { toValue: 0.35, duration: 260, useNativeDriver: true }),
        Animated.timing(blinkAnim, { toValue: 1, duration: 260, useNativeDriver: true }),
      ]),
    ).start();
    setAlertOverlay({ visible: true, message, type });
  };
  const dismissAlert = () => {
    Vibration.cancel();
    stopAlertSound();
    blinkAnim.stopAnimation();
    setAlertOverlay({ visible: false, message: '', type: null });
  };

  const triggerManualSafetyAlert = (type: AlertType) => {
    Vibration.vibrate([0, 400, 180, 400]);
    if (type === 'overspeeding') {
      const now = Date.now();
      if (now - lastManualOverspeedTriggerAtRef.current < 900) return;
      lastManualOverspeedTriggerAtRef.current = now;
      const nextCount = drive.speedingEvents + 1;
      prevSpeedingRef.current = nextCount;
      updateDrive({ speedingEvents: nextCount, score: drive.speedingEvents + drive.aggressiveEvents === 0 ? 0 : drive.score - 8 });
      manualOverspeedTokenRef.current += 1;
      const token = manualOverspeedTokenRef.current;
      overspeedSoundActiveRef.current = true;
      manualOverspeedUntilRef.current = now + 6500;
      if (manualOverspeedTimerRef.current) clearTimeout(manualOverspeedTimerRef.current);
      manualOverspeedTimerRef.current = setTimeout(() => {
        if (token !== manualOverspeedTokenRef.current) return;
        manualOverspeedTimerRef.current = null;
        manualOverspeedUntilRef.current = 0;
        if (driveSpeedRef.current <= 100) {
          overspeedSoundActiveRef.current = false;
          clearInlineAlertTimers();
          setInlineSafetyAlert(null);
          stopAlertSound();
        }
      }, 6500);
      startAlertSound('overspeeding', true);
      showInlineSafetyAlert('speeding');
      return;
    } else if (type === 'aggressive') {
      const nextCount = drive.aggressiveEvents + 1;
      prevAggressiveRef.current = nextCount;
      updateDrive({ aggressiveEvents: nextCount, score: drive.speedingEvents + drive.aggressiveEvents === 0 ? 0 : drive.score - 12 });
      startAlertSound('aggressive', false);
      showInlineSafetyAlert('aggressive');
      if (aggressiveSoundTimerRef.current) clearTimeout(aggressiveSoundTimerRef.current);
      aggressiveSoundTimerRef.current = setTimeout(() => {
        if (!overspeedSoundActiveRef.current) stopAlertSound();
      }, 4500);
      return;
    }
    if (type === 'phoneFocus') {
      showFamilyDrivingReminder();
    }
  };

  const triggerTestingPersonalizedAlert = (type: AlertType) => {
    if (type === 'phoneFocus') {
      showFamilyDrivingReminder();
    }
  };

  const triggerCrashAheadDemo = () => {
    showBottomInfoAlert({
      type: 'crashAhead',
      tone: 'red',
      icon: 'car-sport',
      title: shouldUseIndonesian() ? 'Demo crash ahead' : 'Demo crash ahead',
      message: shouldUseIndonesian()
        ? 'Simulasi: ada laporan kecelakaan di ruas depan. Kurangi kecepatan dan jaga jarak aman.'
        : 'Simulation: a crash has been reported ahead. Slow down and keep a safe distance.',
    }, 6500);
  };

  const triggerReadinessNudgeDemo = () => {
    const demoResult = readinessResultRef.current ?? readinessResult ?? createReadinessResult('medium', 55);
    showReadinessNudge(demoResult);
  };

  const triggerReadinessDowngradeDemo = () => {
    const current = readinessResultRef.current ?? readinessResult ?? createReadinessResult('low', 82);
    const next = downgradeReadinessResult(current);
    readinessResultRef.current = next;
    setReadinessResult(next);
    scheduleReadinessNudges(next);
    scheduleReadinessDowngrade(next);
    showReadinessNudge(next);
  };

  const triggerNewsNotificationDemo = async () => {
    await showRandomCachedNewsNotification(shouldUseIndonesian() ? 'id' : 'en');
  };

  const dismissManualSafetyAlert = () => {
    Vibration.cancel();
    stopAlertSound();
    setManualSafetyAlert(null);
  };

  function triggerPersonalizedSafetyAlert(type: AlertType, currentValue: number, limitValue: number) {
    const now = Date.now();
    const anyVisible = manualSafetyAlert?.visible || personalizedSafetyAlert?.visible || alertOverlay.visible;
    if (anyVisible || now - lastSafetyModalAtRef.current < 90 * 1000) return false;
    lastSafetyModalAtRef.current = now;
    Vibration.vibrate([0, 450, 180, 450]);
    startAlertSound(type === 'aggressive' ? 'aggressive' : 'overspeeding', type !== 'aggressive');
    setPersonalizedSafetyAlert({ visible: true, type, currentValue, limitValue });
    return true;
  }

  const dismissPersonalizedSafetyAlert = () => {
    Vibration.cancel();
    stopAlertSound();
    setPersonalizedSafetyAlert(null);
  };

  useEffect(() => {
    return;
  }, [manualSafetyAlert?.visible, personalizedSafetyAlert?.visible, alertOverlay.visible]);

  useEffect(() => {
    return;
  }, [
    elapsed,
    drive.preDriveCheck,
    drive.currentSpeed,
    user,
    manualSafetyAlert?.visible,
    personalizedSafetyAlert?.visible,
    alertOverlay.visible,
  ]);

  // ── Camera lock/unlock ────────────────────────────────────────────────────
  const handleMapPanDrag = () => {
    setCameraLocked(false);
    cameraLockedRef.current = false;
    if (relockTimeout.current) clearTimeout(relockTimeout.current);
    relockTimeout.current = setTimeout(() => {
      setCameraLocked(true);
      cameraLockedRef.current = true;
    }, AUTO_RELOCK_MS);
  };

  const handleRelockCamera = () => {
    if (relockTimeout.current) clearTimeout(relockTimeout.current);
    setCameraLocked(true);
    cameraLockedRef.current = true;
    if (locRef.current) {
      const route = routesRef.current[activeIdxRef.current];
      const step = route?.steps[stepIdxRef.current];
      const navigating = !!destRef.current && !!route;
      const targetHeading = navigating && route
        ? navigationBearing(route, step, passedPtRef.current, locRef.current)
        : headingRef.current;
      const cameraHeading = navigating ? smoothHeading(lastCameraHeadingRef.current, targetHeading || 0) : 0;
      lastCameraHeadingRef.current = cameraHeading;
      if (navigating) setNavMarkerHeading(cameraHeading);
      const cameraCenter = navigating
        ? offsetCoordinate(locRef.current, cameraHeading, isLandscape ? NAV_LOOKAHEAD_LS_M : NAV_LOOKAHEAD_M)
        : locRef.current;
      mapRef.current?.animateCamera(
        {
          center: cameraCenter,
          heading: navigating ? cameraHeading : 0,
          pitch: navigating ? NAV_FOLLOW_PITCH : 0,
          zoom: navigating ? NAV_FOLLOW_ZOOM : 17,
        },
        { duration: 700 },
      );
    }
  };

  // ── Search ────────────────────────────────────────────────────────────────
  const fetchSuggestions = async (text: string) => {
    if (text.length < 3) { setSuggestions([]); return; }
    setSearchLoading(true);
    try {
      const bias = currentLocation
        ? `&location=${currentLocation.latitude},${currentLocation.longitude}&radius=50000` : '';
      const url  = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(text)}${bias}&key=${GOOGLE_API_KEY}`;
      const data = await (await fetch(url)).json();
      setSuggestions(data.predictions ?? []);
    } catch { setSuggestions([]); }
    setSearchLoading(false);
  };

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
    searchDebounce.current = setTimeout(() => fetchSuggestions(text), 400);
  };

  const clearSearchInput = () => {
    setSearchQuery('');
    setSuggestions([]);
    setSearchLoading(false);
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
  };

  const startVoiceDestinationSearch = async () => {
    if (Platform.OS !== 'android' || !ZenDnd?.startSpeechRecognition) {
      Alert.alert(shouldUseIndonesian() ? 'Voice search belum tersedia' : 'Voice search is not available');
      return;
    }
    try {
      const spoken = await ZenDnd.startSpeechRecognition(shouldUseIndonesian() ? 'id-ID' : 'en-US');
      const text = spoken?.trim();
      if (!text) return;
      setShowSearch(true);
      handleSearchChange(text);
    } catch {
      Alert.alert(shouldUseIndonesian() ? 'Tidak bisa membuka voice search' : 'Could not open voice search');
    }
  };

  const rememberDestination = async (dest: Dest) => {
    const item: RecentDestination = {
      ...dest,
      id: `${dest.latitude.toFixed(6)},${dest.longitude.toFixed(6)}`,
      description: dest.name,
      savedAt: Date.now(),
    };
    const next = [
      item,
      ...recentDestinations.filter((recent) => recent.id !== item.id),
    ].slice(0, 8);
    setRecentDestinations(next);
    try {
      await AsyncStorage.setItem(RECENT_DESTINATIONS_KEY, JSON.stringify(next));
    } catch {}
  };

  const beginDriveSession = (check: PreDriveCheck, result?: ReadinessResult) => {
    suppressPictureInPicture(10000);
    resetDrive();
    setElapsed(0);
    prevSpeedingRef.current = 0;
    prevAggressiveRef.current = 0;
    fatiguePromptedRef.current = false;
    lastDrowsyAlertAtRef.current = 0;
    lastEmotionalAlertAtRef.current = 0;
    stopDrivingAlertSound();
    if (result) {
      activateReadinessResult(result);
    } else {
      setReadinessResult(null);
      readinessResultRef.current = null;
    }
    if (timerRef.current) clearInterval(timerRef.current);
    updateDrive({
      isActive: true,
      startTime: Date.now(),
      preDriveCheck: check,
    });
    timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
  };

  const beginNavigationTo = (dest: Dest) => {
    setDestination(dest);
    destRef.current = dest;
    routeWarmupUntilRef.current = Date.now() + ROUTE_START_WARMUP_MS;
    handleRelockCamera();
    fetchRoutesFrom(dest, currentLocation);
  };

  const startNavigationTo = (dest: Dest) => {
    if (!drive.isActive) {
      setPendingDestination(dest);
      setReadinessCheck({
        kssScore: null,
        tiredLevel: null,
        emotionLevel: null,
        phoneFocus: 'away',
      });
      setShowReadinessCheck(true);
      return;
    }
    beginNavigationTo(dest);
  };

  const submitReadinessCheck = () => {
    if (
      !pendingDestination ||
      readinessCheck.kssScore === null ||
      readinessCheck.tiredLevel === null ||
      readinessCheck.emotionLevel === null
    ) return;

    const check: PreDriveCheck = {
      kssScore: readinessCheck.kssScore,
      isTired: readinessCheck.tiredLevel === 'tired',
      isEmotional: readinessCheck.emotionLevel !== 'calm',
      noPhone: true,
      checkedAt: Date.now(),
    };
    const dest = pendingDestination;
    setShowReadinessCheck(false);
    setPendingDestination(null);
    const result = evaluateReadiness(readinessCheck);
    const startAfterReadiness = () => {
      setShowReadinessCheck(false);
      setPendingDestination(null);
      beginDriveSession(check, result);
      beginNavigationTo(dest);
      setTimeout(() => showReadinessResultAlert(result), 350);
    };

    if (result.level === 'high') {
      setHighRiskConfirmation({ result, check, dest });
      setReadinessResult(result);
      showReadinessResultAlert(result);
      return;
    }

    startAfterReadiness();
  };

  const cancelReadinessCheck = () => {
    setShowReadinessCheck(false);
    setPendingDestination(null);
    setSearchQuery('');
    setSuggestions([]);
  };

  const selectDestination = async (item: Suggestion) => {
    Keyboard.dismiss();
    setSuggestions([]);
    setSearchQuery(item.description);
    setShowSearch(false);
    try {
      const url  = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${item.place_id}&fields=geometry&key=${GOOGLE_API_KEY}`;
      const data = await (await fetch(url)).json();
      const loc  = data.result.geometry.location;
      const dest: Dest = { latitude: loc.lat, longitude: loc.lng, name: item.description };
      rememberDestination(dest);
      startNavigationTo(dest);
    } catch { Alert.alert('Error', 'Could not get destination.'); }
  };

  const selectRecentDestination = (item: RecentDestination) => {
    Keyboard.dismiss();
    setSuggestions([]);
    setSearchQuery(item.description);
    setShowSearch(false);
    const dest: Dest = { latitude: item.latitude, longitude: item.longitude, name: item.name };
    rememberDestination(dest);
    startNavigationTo(dest);
  };

  // ── Fetch routes with traffic + alternatives ──────────────────────────────
  const fetchRoutesFrom = async (dest: Dest, from: LatLng | null) => {
    if (!from) return;
    setIsRerouting(true);
    isReroutingRef.current = true;
    try {
      const url =
        `https://maps.googleapis.com/maps/api/directions/json` +
        `?origin=${from.latitude},${from.longitude}` +
        `&destination=${dest.latitude},${dest.longitude}` +
        `&mode=driving` +
        `&alternatives=true` +
        `&departure_time=now` +
        `&traffic_model=best_guess` +
        `&language=${i18n.language}` +
        `&key=${GOOGLE_API_KEY}`;

      const data = await (await fetch(url)).json();
      if (!data.routes?.length) {
        Alert.alert(t('routeNotFound'));
        setIsRerouting(false); isReroutingRef.current = false; return;
      }

      const parsed: RouteOption[] = data.routes.map((r: any, idx: number) => {
        const leg = r.legs[0];
        const legDuration        = leg.duration?.value ?? 0;
        const legDurationTraffic = leg.duration_in_traffic?.value ?? legDuration;
        const ratio = legDurationTraffic / (legDuration || 1);

        const colors =
          ratio >= 2.0 ? [ROUTE_BLUE, ROUTE_ORANGE, ROUTE_RED] :
          ratio >= 1.5 ? [ROUTE_BLUE, ROUTE_YELLOW, ROUTE_ORANGE] :
          ratio >= 1.2 ? [ROUTE_BLUE, ROUTE_YELLOW, ROUTE_BLUE] :
                         [ROUTE_BLUE, ROUTE_BLUE,   ROUTE_BLUE];

        const steps: NavStep[] = leg.steps.map((s: any, stepIndex: number) => {
          const durationSec = s.duration?.value ?? 0;
          const travelledDistance = leg.steps
  .slice(0, stepIndex)
  .reduce((sum: number, step: any) => sum + (step.distance?.value || 0), 0);

const progress = travelledDistance / (leg.distance?.value || 1);

const third = Math.floor(progress * 3);
          const cleanInstruction = s.html_instructions.replace(/<[^>]+>/g, '');
          const maneuver = s.maneuver ?? '';
          return {
            instruction:      cleanInstruction,
            maneuver,
            distanceText:     s.distance?.text ?? '',
            distanceValue:    s.distance?.value ?? 0,
            durationSec,
            durationTrafficS: durationSec,
            endLocation:      { latitude: s.end_location.lat, longitude: s.end_location.lng },
            polyline:         decodePolyline(s.polyline.points),
            color:            colors[Math.min(third, 2)],
            laneGuidance:     laneGuidanceFromInstruction(cleanInstruction, maneuver),
          };
        });

        const labels = [t('bestRoute'), `${t('alternativeRoute')} 1`, `${t('alternativeRoute')} 2`];
        return {
          id:               `route_${idx}`,
          label:            labels[idx] ?? `${t('alternativeRoute')} ${idx + 1}`,
          summary:          r.summary ?? '',
          distanceText:     leg.distance?.text ?? '',
          durationText:     leg.duration_in_traffic?.text ?? leg.duration?.text ?? '',
          durationTrafficS: leg.duration_in_traffic?.value ?? leg.duration?.value ?? 0,
          steps,
          overviewCoords:   decodePolyline(r.overview_polyline.points),
        };
      });

      parsed.sort((a, b) => a.durationTrafficS - b.durationTrafficS);
      if (parsed[0]) parsed[0].label = t('bestRoute');

      setRoutes(parsed);
      routesRef.current    = parsed;
      setActiveRouteIdx(0);
      activeIdxRef.current = 0;
      setCurrentStepIdx(0);
      stepIdxRef.current   = 0;
      setPassedPtIdx(0);
      passedPtRef.current  = 0;
      offRouteSinceRef.current = null;
      offRouteTicksRef.current = 0;
      hasCameraHeadingRef.current = false;
      routeWarmupUntilRef.current = Date.now() + ROUTE_START_WARMUP_MS;
      setShowAltRoutes(false);
    } catch { Alert.alert('Error', 'Tidak dapat mengambil rute.'); }
    setIsRerouting(false);
    isReroutingRef.current = false;
  };

  const switchRoute = (idx: number) => {
    setActiveRouteIdx(idx);
    activeIdxRef.current = idx;
    setCurrentStepIdx(0);
    stepIdxRef.current   = 0;
    setPassedPtIdx(0);
    passedPtRef.current  = 0;
    offRouteSinceRef.current = null;
    offRouteTicksRef.current = 0;
    hasCameraHeadingRef.current = false;
    setShowAltRoutes(false);
  };

  const clearRoute = () => {
    setDestination(null);
    setRoutes([]);
    setCurrentStepIdx(0);
    setPassedPtIdx(0);
    setSearchQuery('');
    setFloatingMode(false);
    destRef.current      = null;
    routesRef.current    = [];
    stepIdxRef.current   = 0;
    passedPtRef.current  = 0;
    offRouteSinceRef.current = null;
    offRouteTicksRef.current = 0;
    hasCameraHeadingRef.current = false;
    routeWarmupUntilRef.current = 0;
    floatingModeRef.current = false;
    activeIdxRef.current = 0;
    setShowAltRoutes(false);
    setReadinessResult(null);
    crashAheadCheckedRouteRef.current = '';
    stopDrivingAlertSound();
    if (Platform.OS === 'android') ZenDnd?.setAutoPictureInPicture?.(false).catch(() => {});
  };

  const handleEndDrive = () => {
    Alert.alert(t('endDriveTitle'), t('endDriveMessage'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('end'), style: 'destructive',
        onPress: async () => {
          stopDrivingAlertSound();
          if (timerRef.current) clearInterval(timerRef.current);
          if (user) {
            try {
              await saveDriveSession(user.uid, {
                ...drive,
                isActive:   false,
                duration:   elapsed,
                score:      drive.score    ?? 0,
                distance:   drive.distance ?? 0,
                date:       new Date().toISOString(),        // ✅ required by records.tsx groupByMonth
                startTime:  drive.startTime ?? Date.now(),   // ✅ required for duration display
                endTime:    Date.now(),                      // ✅ required for duration display
              });
              const freshProfile = await getProfile(user.uid);
if (freshProfile) setUser(freshProfile);
            } catch (e: any) {
              Alert.alert('Save Error', e?.message ?? JSON.stringify(e));
            }
          }
          resetDrive();
          clearRoute();
          setElapsed(0);
        },
      },
    ]);
  };

  const handleEndDriveSafe = () => {
    if (saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    let didConfirmEnd = false;

    Alert.alert(t('endDriveTitle'), t('endDriveMessage'), [
      {
        text: t('cancel'),
        style: 'cancel',
        onPress: () => { saveInFlightRef.current = false; },
      },
      {
        text: t('end'), style: 'destructive',
        onPress: async () => {
          didConfirmEnd = true;
          setSavingDrive(true);
          stopDrivingAlertSound();
          await disableZenDnd();
          if (timerRef.current) clearInterval(timerRef.current);

          const finalPoints = calculateDrivePoints(elapsed, drive.speedingEvents, drive.aggressiveEvents);
          const startedAt = drive.startTime ?? Date.now();
          const endedAt = Date.now();
          const summary = {
            points: finalPoints,
            duration: elapsed,
            distance: drive.distance ?? 0,
            speedingEvents: drive.speedingEvents,
            aggressiveEvents: drive.aggressiveEvents,
          };

          try {
            if (user) {
              await saveDriveSession(user.uid, {
                ...drive,
                sessionId: `${user.uid}-${startedAt}`,
                isActive: false,
                duration: elapsed,
                score: finalPoints,
                safetyScore: drive.score ?? 0,
                distance: drive.distance ?? 0,
                date: new Date(endedAt).toISOString(),
                startTime: startedAt,
                endTime: endedAt,
              });
              const nextVehicles = applyDistanceToPrimaryVehicle(user.vehicles ?? [], drive.distance ?? 0);
              const primaryVehicle = nextVehicles.find((vehicle) => vehicle.isPrimary) ?? nextVehicles[0];
              if (nextVehicles !== user.vehicles) {
                await updateProfile(user.uid, { vehicles: nextVehicles });
              }
              const nearItems = getNearMaintenanceItems(primaryVehicle);
              if (primaryVehicle && nearItems.length > 0) {
                const vehicleName = `${primaryVehicle.brand}${primaryVehicle.model ? ` ${primaryVehicle.model}` : ''} ${primaryVehicle.year}`;
                const detail = nearItems
                  .map((item) => `${t(maintenanceLabelKey(item.key))}: ${item.remainingKm <= 0 ? t('overdue') : `${item.remainingKm} km ${t('kmRemaining')}`}`)
                  .join(' | ');
                await showVehicleMaintenanceReminder(vehicleName, detail);
              }
              const freshProfile = await getProfile(user.uid);
              if (freshProfile) setUser(freshProfile);
            }
            resetDrive();
            setDriveSummary(summary);
          } catch (e: any) {
            saveInFlightRef.current = false;
            Alert.alert('Save Error', e?.message ?? JSON.stringify(e));
          } finally {
            setSavingDrive(false);
          }
        },
      },
    ], {
      onDismiss: () => {
        if (!didConfirmEnd) saveInFlightRef.current = false;
      },
    });
  };

  const closeDriveSummary = () => {
    setDriveSummary(null);
    saveInFlightRef.current = false;
    stopDrivingAlertSound();
    clearRoute();
    setElapsed(0);
  };

  const callContact = async (contact: typeof contacts[number]) => {
    const location = await getEmergencyLocationSnapshot(locRef.current);
    await openEmergencyWhatsApp(contact, location, i18n.language);
    setShowEmergency(false);
  };

  const openEmergencyList = () => {
    if (sosTapTimerRef.current) clearTimeout(sosTapTimerRef.current);
    sosTapTimerRef.current = null;
    lastSosTapRef.current = 0;
    setShowEmergency(true);
  };

  const triggerEmergencySos = () => {
    const now = Date.now();
    if (now - lastSosTapRef.current < 360) {
      openEmergencyList();
      return;
    }
    lastSosTapRef.current = now;
    if (sosTapTimerRef.current) clearTimeout(sosTapTimerRef.current);
    sosTapTimerRef.current = setTimeout(() => {
      const priorityContact = getPriorityEmergencyContact(userContacts);
      if (priorityContact) callContact(priorityContact);
      lastSosTapRef.current = 0;
      sosTapTimerRef.current = null;
    }, 260);
  };

  // ── Derived render data ───────────────────────────────────────────────────
  const scoreColor = drive.score >= 80 ? Colors.primary : drive.score >= 50 ? Colors.warning : Colors.danger;

  const passedCoords = activeRoute
    ? activeRoute.overviewCoords.slice(0, Math.max(0, passedPtIdx + 1))
    : [];

  const remainingSegments: { coords: LatLng[]; color: string }[] = [];
  const isFloatingNav = floatingMode && !!destination;
  if (activeRoute && currentLocation) {
    for (let si = 0; si < activeRoute.steps.length; si++) {
      const step = activeRoute.steps[si];
      if (si < displayStepIdx) continue;
      if (si === displayStepIdx) {
        let closestPt = 0, minD = Infinity;
        step.polyline.forEach((pt, pi) => {
          const d = distM(currentLocation, pt);
          if (d < minD) { minD = d; closestPt = pi; }
        });
        const rem = step.polyline.slice(closestPt);
        if (rem.length > 1) remainingSegments.push({ coords: rem, color: step.color });
      } else {
        if (step.polyline.length > 1) remainingSegments.push({ coords: step.polyline, color: step.color });
      }
    }
  }

  // ─── RENDER ──────────────────────────────────────────────────────────────
  const readinessComplete =
    readinessCheck.kssScore !== null &&
    readinessCheck.tiredLevel !== null &&
    readinessCheck.emotionLevel !== null;
  const kssChoices = [
    { value: 1, emoji: '😀', label: shouldUseIndonesian() ? 'Tidak Mengantuk' : 'Not sleepy', deduction: 0 },
    { value: 2, emoji: '😐', label: shouldUseIndonesian() ? 'Sedikit Mengantuk' : 'A little sleepy', deduction: 15 },
    { value: 3, emoji: '😴', label: shouldUseIndonesian() ? 'Mengantuk' : 'Sleepy', deduction: 35 },
  ];
  const sleepDurationChoices = [
    { value: 'energetic' as const, emoji: '🌙', label: shouldUseIndonesian() ? '> 7 jam' : '> 7 hours', deduction: 0 },
    { value: 'normal' as const, emoji: '⏰', label: shouldUseIndonesian() ? '5-7 jam' : '5-7 hours', deduction: 10 },
    { value: 'tired' as const, emoji: '⚠️', label: shouldUseIndonesian() ? '< 5 jam' : '< 5 hours', deduction: 25 },
  ];
  const tiredChoices = [
    { value: 'energetic' as const, emoji: '⚡', label: t('tiredEnergetic') },
    { value: 'normal' as const, emoji: '🙂', label: t('tiredNormal') },
    { value: 'tired' as const, emoji: '🥱', label: t('tiredTired') },
  ];
  const emotionChoices = [
    { value: 'calm' as const, emoji: '😊', label: shouldUseIndonesian() ? 'Tenang & Fokus' : 'Calm & focused', deduction: 0 },
    { value: 'uneasy' as const, emoji: '😐', label: shouldUseIndonesian() ? 'Biasa Saja' : 'Neutral', deduction: 5 },
    { value: 'stressed' as const, emoji: '😟', label: shouldUseIndonesian() ? 'Stres / Lelah' : 'Stressed / tired', deduction: 15 },
  ];
  const phoneChoices = [
    { value: 'away' as const, emoji: '📵', label: t('phoneAway') },
    { value: 'reminder' as const, emoji: '🔕', label: t('phoneReminder') },
    { value: 'distracted' as const, emoji: '📱', label: t('phoneDistracted') },
  ];
  const showDriveTaskbar =
    !isLandscape &&
    !destination &&
    !showSearch &&
    !showReadinessCheck &&
    !isFloatingNav;
  const driveTaskTabs = [
    { key: 'navigation', label: t('navigation'), icon: 'navigate', route: '/drive' },
    { key: 'news', label: t('newsSource'), icon: 'newspaper', route: '/(tabs)/news' },
    { key: 'progress', label: t('progress'), icon: 'stats-chart', route: '/(tabs)/progress' },
    { key: 'profile', label: t('profile'), icon: 'person', route: '/(tabs)/profile' },
  ];
  const openTaskTab = (route: string) => {
    if (route === '/drive') return;
    suppressPictureInPicture();
    router.replace(route as any);
  };
  const readinessFeedbackTone = readinessFeedback ? readinessFeedbackVisual(readinessFeedback.result.level) : null;
  const readinessFeedbackTitle = readinessFeedback
    ? readinessFeedback.result.level === 'low'
      ? (shouldUseIndonesian() ? 'Layak Berkendara' : 'Ready to Drive')
      : readinessFeedback.result.level === 'medium'
        ? (shouldUseIndonesian() ? 'Layak Berkendara Dengan Perhatian' : 'Drive With Extra Care')
        : (shouldUseIndonesian() ? 'Tidak Direkomendasikan Berkendara' : 'Driving Not Recommended')
    : '';

  return (
    <View style={styles.container}>

      {/* ── MAP ── */}
      {region && (
        <MapView
          key={isDark ? 'map-dark' : 'map-light'}
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_GOOGLE}
          initialRegion={region}
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsTraffic={true}
          customMapStyle={isDark ? darkMapStyle : []}
          onPanDrag={handleMapPanDrag}
          onMapReady={() => {
            mapReadyRef.current = true;
            setMapReady(true);
            const pendingCenter = pendingMapCenterRef.current ?? currentLocation;
            if (pendingCenter) {
              pendingMapCenterRef.current = null;
              mapRef.current?.animateCamera(
                { center: pendingCenter, zoom: 17, pitch: 0, heading: 0 },
                { duration: 250 },
              );
            }
          }}
          rotateEnabled
          pitchEnabled
        >
          {passedCoords.length > 1 && (
            <Polyline
              coordinates={passedCoords}
              strokeColor={ROUTE_GRAY}
              strokeWidth={8}
              lineCap="round"
              zIndex={1}
            />
          )}

          {routes.map((rt, idx) => {
            if (idx === activeRouteIdx) return null;
            return (
              <Polyline
                key={`${rt.id}_alt`}
                coordinates={rt.overviewCoords}
                strokeColor="rgba(100,100,180,0.5)"
                strokeWidth={9}
                tappable
                onPress={() => switchRoute(idx)}
                zIndex={2}
              />
            );
          })}

          {remainingSegments.map((seg, i) =>
            seg.coords.length > 1 ? (
              [
                <Polyline
                  key={`casing_${i}`}
                  coordinates={seg.coords}
                  strokeColor={ROUTE_CASING}
                  strokeWidth={14}
                  lineCap="round"
                  lineJoin="round"
                  zIndex={3}
                />,
                <Polyline
                  key={`fill_${i}`}
                  coordinates={seg.coords}
                  strokeColor={seg.color}
                  strokeWidth={9}
                  lineCap="round"
                  lineJoin="round"
                  zIndex={4}
                />,
              ]
            ) : null,
          )}

          {currentLocation && (
            <Marker
              key={destination ? 'nav-marker' : 'free-marker'}
              coordinate={currentLocation}
              anchor={{ x: 0.5, y: 0.5 }}
              flat
              rotation={destination ? navMarkerHeading : heading}
              tracksViewChanges={false}
              zIndex={10}
            >
              <View style={styles.markerHalo}>
                <View style={styles.markerCircle}>
                  <Ionicons
                    name="navigate"
                    size={24}
                    color="#FFFFFF"
                    style={{ transform: [{ rotate: '-45deg' }] }}
                  />
                </View>
              </View>
            </Marker>
          )}

          {destination && (
            <Marker coordinate={destination} title={destination.name} pinColor="#EA4335" />
          )}
        </MapView>
      )}

      {(!mapReady || (isLocating && !currentLocation)) && !showSearch && !isFloatingNav && (
        <View style={[styles.mapLoadingPill, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.mapLoadingText, { color: colors.textSecondary }]}>
            {mapReady ? t('loading') : 'Loading map'}
          </Text>
        </View>
      )}

      {!cameraLocked && !isFloatingNav && (
        <TouchableOpacity
          style={[
            styles.relockBtn,
            isLandscape ? { bottom: 100, right: 16 } : { bottom: 170, right: 16 },
          ]}
          onPress={handleRelockCamera}
          activeOpacity={0.85}
        >
          <Ionicons name="locate" size={22} color="#1A73E8" />
        </TouchableOpacity>
      )}

      {/* ══ PORTRAIT ══ */}
      {isFloatingNav && destination && (
        <SafeAreaView edges={[]} style={styles.pipHud} pointerEvents="box-none">
          <View style={styles.pipNavWrap}>
            <NavCard
              step={currentStep}
              nextStep={nextStep}
              distText={distToStepTxt}
              distMeters={distToStep}
              eta={remainingEtaTxt}
              arrivalTime={arrivalTimeTxt}
              stepIdx={currentStepIdx}
              totalSteps={activeRoute?.steps.length ?? 0}
              isRerouting={isRerouting}
              destName={destination.name}
              onClearDest={() => setShowSearch(true)}
              compact
              floating
              onShowAlt={() => {}}
              altCount={0}
            />
          </View>
        </SafeAreaView>
      )}

      {!isLandscape && !isFloatingNav && (
        <>
          {false && !destination && (
            <SafeAreaView edges={['top']} style={styles.topBar}>
              <View style={styles.topCard}>
                <MetricBlock value={`${drive.currentSpeed}`} label={t('speed')} />
                <View style={styles.div} />
                <MetricBlock value={formatTime(elapsed)} label={t('driveTime')} />
                <View style={styles.div} />
                <MetricBlock value={drive.distance.toFixed(1)} label="km" />
                <View style={styles.div} />
                <MetricBlock value={`${drive.score}`} label={t('driveScore')} color={scoreColor} />
              </View>
            </SafeAreaView>
          )}

          {destination && (
            <SafeAreaView edges={['top']} style={styles.topBar}>
              <NavCard
                step={currentStep}
                nextStep={nextStep}
                distText={distToStepTxt}
                distMeters={distToStep}
                eta={remainingEtaTxt}
                arrivalTime={arrivalTimeTxt}
                stepIdx={currentStepIdx}
                totalSteps={activeRoute?.steps.length ?? 0}
                isRerouting={isRerouting}
                destName={destination.name}
                onClearDest={() => setShowSearch(true)}
                compact={false}
                onShowAlt={() => setShowAltRoutes((v) => !v)}
                altCount={routes.length - 1}
              />
              <View style={styles.navTopTestRow}>
                <TouchableOpacity style={[styles.navTopTestBtn, { backgroundColor: '#DC2626' }]} onPress={() => triggerManualSafetyAlert('overspeeding')}>
                  <Ionicons name="speedometer" size={13} color="#fff" />
                  <Text style={styles.navTopTestText}>Speed</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.navTopTestBtn, { backgroundColor: '#D97706' }]} onPress={() => triggerManualSafetyAlert('aggressive')}>
                  <Ionicons name="warning" size={13} color="#fff" />
                  <Text style={styles.navTopTestText}>Aggro</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.navTopTestBtn, { backgroundColor: '#0F766E' }]} onPress={() => triggerTestingPersonalizedAlert('phoneFocus')}>
                  <Ionicons name="phone-portrait" size={13} color="#fff" />
                  <Text style={styles.navTopTestText}>{t('triggerFamily')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.navTopTestBtn, { backgroundColor: '#991B1B' }]} onPress={triggerCrashAheadDemo}>
                  <Ionicons name="car-sport" size={13} color="#fff" />
                  <Text style={styles.navTopTestText}>{t('triggerCrash')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.navTopTestBtn, { backgroundColor: '#334155' }]} onPress={triggerReadinessNudgeDemo}>
                  <Ionicons name="notifications" size={13} color="#fff" />
                  <Text style={styles.navTopTestText}>Nudge</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.navTopTestBtn, { backgroundColor: '#2563EB' }]} onPress={triggerNewsNotificationDemo}>
                  <Ionicons name="newspaper" size={13} color="#fff" />
                  <Text style={styles.navTopTestText}>News</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.navTopTestBtn, { backgroundColor: '#7C3AED' }]} onPress={triggerReadinessDowngradeDemo}>
                  <Ionicons name="time" size={13} color="#fff" />
                  <Text style={styles.navTopTestText}>2h</Text>
                </TouchableOpacity>
              </View>
              {showAltRoutes && routes.length > 1 && (
                <View style={[styles.altPanel, { backgroundColor: isDark ? '#1E1E1E' : '#FFF' }]}>
                  {routes.map((rt, idx) => (
                    <TouchableOpacity
                      key={rt.id}
                      style={[styles.altRow, idx === activeRouteIdx && styles.altRowActive]}
                      onPress={() => switchRoute(idx)}
                    >
                      <Ionicons
                        name={idx === 0 ? 'star' : 'git-branch'}
                        size={16}
                        color={idx === activeRouteIdx ? ROUTE_BLUE : Colors.textMuted}
                      />
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={[styles.altLabel, idx === activeRouteIdx && { color: ROUTE_BLUE }]}>
                          {rt.label}
                        </Text>
                        <Text style={styles.altSub}>{`via ${rt.summary} · ${rt.distanceText}`}</Text>
                      </View>
                      <Text style={[styles.altTime, idx === activeRouteIdx && { color: ROUTE_BLUE }]}>
                        {rt.durationText}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </SafeAreaView>
          )}

          {destination && (
            <View style={[styles.speedChip, { bottom: 180, left: 16 }]}>
              <Text style={styles.speedChipNum}>{drive.currentSpeed}</Text>
              <Text style={styles.speedChipUnit}>km/h</Text>
            </View>
          )}

          {inlineSafetyAlert?.visible && !showSearch && !showReadinessCheck && (
            <View style={[
              styles.navSafetyToast,
              { height: Math.max(158, Math.round(height * 0.25)) },
              inlineSafetyAlert.tone === 'red'
                ? styles.navSafetyToastRed
                : inlineSafetyAlert.tone === 'green'
                  ? styles.navSafetyToastGreen
                  : inlineSafetyAlert.tone === 'teal'
                    ? styles.navSafetyToastTeal
                    : styles.navSafetyToastAmber,
            ]}>
              <View style={styles.navSafetyToastIcon}>
                <Ionicons
                  name={inlineSafetyAlert.icon}
                  size={25}
                  color="#FFFFFF"
                />
              </View>
              <View style={styles.navSafetyToastTextBox}>
                <Text style={styles.navSafetyToastTitle} numberOfLines={2}>{inlineSafetyAlert.title}</Text>
                <Text style={styles.navSafetyToastMessage} numberOfLines={4}>{inlineSafetyAlert.message}</Text>
              </View>
              <TouchableOpacity style={styles.navSafetyToastClose} onPress={dismissInlineSafetyAlert} accessibilityLabel="Close">
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </TouchableOpacity>
              <View style={styles.navSafetyToastProgressTrack}>
                <Animated.View
                  style={[
                    styles.navSafetyToastProgressFill,
                    { transform: [{ scaleX: inlineSafetyProgress }] },
                  ]}
                />
              </View>
            </View>
          )}

          {!destination && !showSearch && (
            <TouchableOpacity
              style={[styles.searchFloatBtn, styles.searchFloatTop]}
              onPress={() => setShowSearch(true)}
            >
              <Ionicons name="search" size={18} color={Colors.textPrimary} />
              <Text style={styles.searchFloatText}>{t('searchDestination')}</Text>
            </TouchableOpacity>
          )}

          {destination && !showSearch && (
            <View style={[styles.bottomBar, { paddingBottom: 6 }]}>
              <View style={styles.navBottomSummary}>
                <View style={styles.navBottomTimeBox}>
                  <Text style={styles.navBottomTime}>{remainingEtaTxt ?? activeRoute?.durationText ?? '--'}</Text>
                  <Text style={styles.navBottomLabel}>{t('remaining')}</Text>
                </View>
                <View style={styles.navBottomTimeBox}>
                  <Text style={styles.navBottomTime}>{arrivalTimeTxt ?? '--'}</Text>
                  <Text style={styles.navBottomLabel}>{t('estimatedArrival')}</Text>
                </View>
                <TouchableOpacity style={styles.navBottomCloseBtn} onPress={handleEndDriveSafe} disabled={savingDrive}>
                  <Ionicons name="exit-outline" size={18} color="#202124" />
                  <Text style={styles.navBottomCloseText}>{t('exitNavigation')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          {destination && contacts.length > 0 && (
            <TouchableOpacity style={styles.emergencyFloat} onPress={triggerEmergencySos} onLongPress={openEmergencyList}>
              <View style={styles.emergencyFloatIcon}>
                <Ionicons name="call" size={16} color="#fff" />
              </View>
              <Text style={styles.emergencyFloatText} numberOfLines={1}>SOS</Text>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* ══ LANDSCAPE ══ */}
      {isLandscape && !isFloatingNav && (
        <SafeAreaView edges={['left','top','bottom']} style={styles.lsWrapper}>
          <View style={styles.lsSidebar}>
            {!destination && (
              <View style={styles.lsMetricsCard}>
                <LsMetric value={`${drive.currentSpeed}`} label="km/h" sublabel={t('speed')} />
                <LsMetric value={formatTime(elapsed)} label="" sublabel={t('driveTime')} />
                <LsMetric value={drive.distance.toFixed(1)} label="km" sublabel="dist" />
                <LsMetric value={`${drive.score}`} label="" sublabel="score" color={scoreColor} />
              </View>
            )}
            {destination && (
              <>
              <NavCard
                step={currentStep}
                nextStep={nextStep}
                distText={distToStepTxt}
                distMeters={distToStep}
                eta={remainingEtaTxt}
                arrivalTime={arrivalTimeTxt}
                stepIdx={currentStepIdx}
                totalSteps={activeRoute?.steps.length ?? 0}
                isRerouting={isRerouting}
                destName={destination.name}
                onClearDest={() => setShowSearch(true)}
                compact
                onShowAlt={() => setShowAltRoutes((v) => !v)}
                altCount={routes.length - 1}
              />
              <View style={styles.lsTopTestRow}>
                <TouchableOpacity style={[styles.testAlarmIconBtn, { backgroundColor: '#DC2626' }]} onPress={() => triggerManualSafetyAlert('overspeeding')}>
                  <Ionicons name="speedometer" size={14} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.testAlarmIconBtn, { backgroundColor: '#D97706' }]} onPress={() => triggerManualSafetyAlert('aggressive')}>
                  <Ionicons name="warning" size={14} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel={t('triggerFamily')} style={[styles.testAlarmIconBtn, { backgroundColor: '#0F766E' }]} onPress={() => triggerTestingPersonalizedAlert('phoneFocus')}>
                  <Ionicons name="phone-portrait" size={14} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel="Trigger crash ahead" style={[styles.testAlarmIconBtn, { backgroundColor: '#991B1B' }]} onPress={triggerCrashAheadDemo}>
                  <Ionicons name="car-sport" size={14} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel="Trigger readiness nudge" style={[styles.testAlarmIconBtn, { backgroundColor: '#334155' }]} onPress={triggerReadinessNudgeDemo}>
                  <Ionicons name="notifications" size={14} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel="Trigger news notification" style={[styles.testAlarmIconBtn, { backgroundColor: '#2563EB' }]} onPress={triggerNewsNotificationDemo}>
                  <Ionicons name="newspaper" size={14} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel="Trigger readiness downgrade" style={[styles.testAlarmIconBtn, { backgroundColor: '#7C3AED' }]} onPress={triggerReadinessDowngradeDemo}>
                  <Ionicons name="time" size={14} color="#fff" />
                </TouchableOpacity>
              </View>
              </>
            )}
            {destination && (
              <View style={styles.lsSpeedChip}>
                <Text style={styles.speedChipNum}>{drive.currentSpeed}</Text>
                <Text style={styles.speedChipUnit}>km/h</Text>
              </View>
            )}
            {!destination && !showSearch && (
              <TouchableOpacity style={styles.lsSearchBtn} onPress={() => setShowSearch(true)}>
                <Ionicons name="search" size={15} color={Colors.textPrimary} />
                <Text style={styles.searchFloatText}>{t('searchDestination')}</Text>
              </TouchableOpacity>
            )}
            {inlineSafetyAlert?.visible && !showSearch && !showReadinessCheck && (
              <View style={[
                styles.lsSafetyToast,
                inlineSafetyAlert.tone === 'red'
                  ? styles.navSafetyToastRed
                  : inlineSafetyAlert.tone === 'green'
                    ? styles.navSafetyToastGreen
                    : inlineSafetyAlert.tone === 'teal'
                      ? styles.navSafetyToastTeal
                      : styles.navSafetyToastAmber,
              ]}>
                <Ionicons
                  name={inlineSafetyAlert.icon}
                  size={22}
                  color="#FFFFFF"
                />
                <View style={styles.lsSafetyToastTextBox}>
                  <Text style={styles.lsSafetyToastTitle} numberOfLines={1}>{inlineSafetyAlert.title}</Text>
                  <Text style={styles.lsSafetyToastText} numberOfLines={3}>{inlineSafetyAlert.message}</Text>
                </View>
                <TouchableOpacity style={styles.lsSafetyToastClose} onPress={dismissInlineSafetyAlert} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="close" size={18} color="#FFFFFF" />
                </TouchableOpacity>
                <View style={styles.navSafetyToastProgressTrack}>
                  <Animated.View
                    style={[
                      styles.navSafetyToastProgressFill,
                      { transform: [{ scaleX: inlineSafetyProgress }] },
                    ]}
                  />
                </View>
              </View>
            )}
            <View style={{ flex: 1 }} />
          </View>
        </SafeAreaView>
      )}

      {isLandscape && !isFloatingNav && destination && (
        <View style={styles.lsBottomSummary}>
          <View style={styles.navBottomTimeBox}>
            <Text style={styles.navBottomTime}>{remainingEtaTxt ?? activeRoute?.durationText ?? '--'}</Text>
            <Text style={styles.navBottomLabel}>{t('remaining')}</Text>
          </View>
          <View style={styles.navBottomTimeBox}>
            <Text style={styles.navBottomTime}>{arrivalTimeTxt ?? '--'}</Text>
            <Text style={styles.navBottomLabel}>{t('estimatedArrival')}</Text>
          </View>
          <TouchableOpacity style={styles.navBottomCloseBtn} onPress={handleEndDriveSafe} disabled={savingDrive}>
            <Ionicons name="exit-outline" size={18} color="#202124" />
            <Text style={styles.navBottomCloseText}>{t('exitNavigation')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {isLandscape && !isFloatingNav && destination && contacts.length > 0 && (
        <TouchableOpacity style={styles.lsEmergencyFloat} onPress={triggerEmergencySos} onLongPress={openEmergencyList}>
          <View style={styles.emergencyFloatIcon}>
            <Ionicons name="call" size={16} color="#fff" />
          </View>
          <Text style={styles.emergencyFloatText} numberOfLines={1}>SOS</Text>
        </TouchableOpacity>
      )}

      {readinessFeedback && readinessFeedbackTone && !showSearch && !showReadinessCheck && (
        <View pointerEvents="box-none" style={styles.readinessFeedbackLayer}>
          <View
            style={[
              styles.readinessFeedbackSheet,
              {
                backgroundColor: readinessFeedback.result.level === 'high' ? '#7F1D1D' : 'rgba(255,255,255,0.98)',
                borderColor: readinessFeedbackTone.accent,
              },
            ]}
          >
            <TouchableOpacity style={styles.readinessFeedbackClose} onPress={dismissReadinessFeedback}>
              <Ionicons name="close" size={18} color={readinessFeedback.result.level === 'high' ? '#FFFFFF' : '#111827'} />
            </TouchableOpacity>
            <View style={[styles.readinessScoreCard, { backgroundColor: readinessFeedbackTone.card }]}>
              <View style={[styles.readinessGauge, { borderColor: readinessFeedbackTone.soft }]}>
                <View style={[styles.readinessGaugeArc, { borderLeftColor: readinessFeedbackTone.accent, borderTopColor: readinessFeedbackTone.accent }]} />
                <Text style={[styles.readinessGaugeValue, { color: readinessFeedbackTone.accent }]}>
                  {readinessFeedback.result.score}
                </Text>
                <Text style={styles.readinessGaugeTotal}>/100</Text>
              </View>
              <View style={styles.readinessScoreCopy}>
                <View style={[styles.readinessBadge, { backgroundColor: readinessFeedbackTone.soft }]}>
                  <Ionicons name={readinessFeedbackTone.icon as any} size={16} color={readinessFeedbackTone.accent} />
                  <Text style={[styles.readinessBadgeText, { color: readinessFeedbackTone.badgeText }]} numberOfLines={2}>
                    {readinessFeedback.result.title}
                  </Text>
                </View>
                <Text style={[styles.readinessScoreTitle, { color: readinessFeedbackTone.text }]} numberOfLines={2}>
                  {readinessFeedbackTitle}
                </Text>
                <Text style={[styles.readinessScoreMessage, { color: readinessFeedbackTone.muted }]} numberOfLines={3}>
                  {readinessFeedback.result.message}
                </Text>
              </View>
            </View>
            <View style={styles.readinessFamilyCard}>
              <View style={styles.familyIllustration}>
                <View style={styles.familyGlow} />
                <View style={[styles.familyHead, styles.familyHeadDad]} />
                <View style={[styles.familyBody, styles.familyBodyDad]} />
                <View style={[styles.familyHead, styles.familyHeadMom]} />
                <View style={[styles.familyBody, styles.familyBodyMom]} />
                <View style={[styles.familyHead, styles.familyHeadChild]} />
                <View style={[styles.familyBody, styles.familyBodyChild]} />
              </View>
              <View style={styles.familyCopy}>
                <View style={[styles.familyHeart, { backgroundColor: readinessFeedbackTone.soft }]}>
                  <Ionicons name="heart" size={18} color={readinessFeedbackTone.accent} />
                </View>
                <Text style={styles.familyTitle}>
                  {shouldUseIndonesian() ? 'Keluarga menunggu Anda di rumah' : 'Your family is waiting at home'}
                </Text>
                <Text style={styles.familyMessage}>
                  {shouldUseIndonesian()
                    ? 'Berkendaralah dengan aman dan sampai tujuan dengan selamat.'
                    : 'Drive safely and arrive at your destination safely.'}
                </Text>
              </View>
            </View>
          </View>
        </View>
      )}

      <Modal visible={!!highRiskConfirmation} transparent animationType="fade">
        <View style={styles.highRiskOverlay}>
          <View style={styles.highRiskCard}>
            <View style={styles.highRiskIcon}>
              <Ionicons name="warning" size={30} color="#FFFFFF" />
            </View>
            <Text style={styles.highRiskTitle}>
              {highRiskConfirmation?.result.title}
            </Text>
            <Text style={styles.highRiskScore}>
              {highRiskConfirmation?.result.score}/100
            </Text>
            <Text style={styles.highRiskMessage} numberOfLines={5}>
              {highRiskConfirmation?.result.message}
            </Text>
            <Text style={styles.highRiskNudge} numberOfLines={2}>
              {shouldUseIndonesian()
                ? 'Keluarga Anda menunggu di rumah. Istirahat dulu adalah pilihan paling aman.'
                : 'Your family is waiting at home. Resting first is the safest choice.'}
            </Text>
            <View style={styles.highRiskActions}>
              <TouchableOpacity
                style={styles.highRiskRestBtn}
                onPress={() => {
                  const result = highRiskConfirmation?.result;
                  setHighRiskConfirmation(null);
                  if (result) showReadinessResultAlert(result);
                }}
              >
                <Text style={styles.highRiskRestText}>
                  {shouldUseIndonesian() ? 'Istirahat dulu' : 'Rest first'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.highRiskStartBtn}
                onPress={() => {
                  const confirmation = highRiskConfirmation;
                  if (!confirmation) return;
                  setHighRiskConfirmation(null);
                  beginDriveSession(confirmation.check, confirmation.result);
                  beginNavigationTo(confirmation.dest);
                  setTimeout(() => showReadinessResultAlert(confirmation.result), 350);
                }}
              >
                <Text style={styles.highRiskStartText}>
                  {shouldUseIndonesian() ? 'Tetap mulai' : 'Start anyway'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showReadinessCheck} transparent animationType="fade">
        <View style={styles.readinessOverlay}>
          <View style={styles.readinessCard}>
            <Text style={styles.readinessTitle}>{t('preDriveCondition')}</Text>
            {!!pendingDestination && (
              <Text style={styles.readinessDestination} numberOfLines={1}>
                {pendingDestination.name}
              </Text>
            )}

            <Text style={styles.readinessQuestion}>
              {shouldUseIndonesian() ? 'Seberapa mengantuk Anda sekarang?' : 'How sleepy are you now?'}
            </Text>
            <View style={styles.sleepinessGrid}>
              {kssChoices.map((item) => {
                const selected = readinessCheck.kssScore === item.value;
                return (
                  <TouchableOpacity
                    key={item.value}
                    style={[styles.sleepinessChoice, selected && styles.emojiChoiceSelected]}
                    onPress={() => setReadinessCheck((prev) => ({ ...prev, kssScore: item.value }))}
                  >
                    <Text style={styles.sleepinessEmoji}>{item.emoji}</Text>
                    <Text style={[styles.sleepinessLabel, selected && styles.emojiLabelSelected]} numberOfLines={2}>{item.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.readinessQuestion}>
              {shouldUseIndonesian() ? 'Berapa lama Anda tidur semalam?' : 'How long did you sleep last night?'}
            </Text>
            <View style={styles.emojiRow}>
              {sleepDurationChoices.map((item) => {
                const selected = readinessCheck.tiredLevel === item.value;
                return (
                  <TouchableOpacity
                    key={String(item.value)}
                    style={[styles.emojiChoice, selected && styles.emojiChoiceSelected]}
                    onPress={() => setReadinessCheck((prev) => ({ ...prev, tiredLevel: item.value }))}
                  >
                    <Text style={styles.emojiIcon}>{item.emoji}</Text>
                    <Text style={[styles.emojiLabel, selected && styles.emojiLabelSelected]}>{item.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.readinessQuestion}>
              {shouldUseIndonesian() ? 'Bagaimana perasaan Anda saat ini?' : 'How do you feel right now?'}
            </Text>
            <View style={styles.emojiRow}>
              {emotionChoices.map((item) => {
                const selected = readinessCheck.emotionLevel === item.value;
                return (
                  <TouchableOpacity
                    key={String(item.value)}
                    style={[styles.emojiChoice, selected && styles.emojiChoiceSelected]}
                    onPress={() => setReadinessCheck((prev) => ({ ...prev, emotionLevel: item.value }))}
                  >
                    <Text style={styles.emojiIcon}>{item.emoji}</Text>
                    <Text style={[styles.emojiLabel, selected && styles.emojiLabelSelected]}>{item.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {false && (
              <>
                <Text style={styles.readinessQuestion}>{t('preDrivePhoneFree')}</Text>
                <View style={styles.emojiRow}>
                  {phoneChoices.map((item) => {
                    const selected = readinessCheck.phoneFocus === item.value;
                    return (
                      <TouchableOpacity
                        key={String(item.value)}
                        style={[styles.emojiChoice, selected && styles.emojiChoiceSelected]}
                        onPress={() => setReadinessCheck((prev) => ({ ...prev, phoneFocus: item.value }))}
                      >
                        <Text style={styles.emojiIcon}>{item.emoji}</Text>
                        <Text style={[styles.emojiLabel, selected && styles.emojiLabelSelected]}>{item.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            <View style={styles.readinessActions}>
              <TouchableOpacity style={styles.readinessCancelBtn} onPress={cancelReadinessCheck}>
                <Text style={styles.readinessCancelText}>{t('cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.readinessStartBtn, !readinessComplete && styles.disabledBtn]}
                onPress={submitReadinessCheck}
                disabled={!readinessComplete}
              >
                <Text style={styles.readinessStartText}>{t('startDrive')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Search panel */}
      {showSearch && !isFloatingNav && (
        <View style={styles.searchPanel}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={18} color={Colors.textMuted} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder={t('searchDestination')}
              placeholderTextColor={Colors.textMuted}
              value={searchQuery}
              onChangeText={handleSearchChange}
              autoFocus
            />
            <TouchableOpacity style={styles.voiceSearchBtn} onPress={startVoiceDestinationSearch}>
              <Ionicons name="mic" size={19} color={Colors.primary} />
            </TouchableOpacity>
            {searchLoading && <ActivityIndicator size="small" color={Colors.primary} />}
            <TouchableOpacity onPress={clearSearchInput}>
              <Ionicons name="close" size={20} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>
          {suggestions.length > 0 && (
            <FlatList
              data={suggestions}
              keyExtractor={(item) => item.place_id}
              style={styles.suggestionList}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <TouchableOpacity style={styles.suggestionItem} onPress={() => selectDestination(item)}>
                  <Ionicons name="location-outline" size={16} color={Colors.textMuted} />
                  <Text style={styles.suggestionText} numberOfLines={2}>{item.description}</Text>
                </TouchableOpacity>
              )}
            />
          )}
          {suggestions.length === 0 && searchQuery.trim().length < 3 && recentDestinations.length > 0 && (
            <View style={styles.recentSearchBlock}>
              <Text style={styles.recentSearchTitle}>{t('recentDestinations')}</Text>
              {recentDestinations.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.suggestionItem}
                  onPress={() => selectRecentDestination(item)}
                >
                  <Ionicons name="time-outline" size={16} color={Colors.textMuted} />
                  <Text style={styles.suggestionText} numberOfLines={2}>{item.description}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {!searchLoading && searchQuery.length >= 3 && suggestions.length === 0 && (
            <Text style={styles.noResults}>{t('noResults')}</Text>
          )}
        </View>
      )}

      {/* Alert overlay */}
      {false && alertOverlay.visible && (
        <TouchableWithoutFeedback onPress={dismissAlert}>
          <View style={[
            styles.alertOverlay,
            alertOverlay.type === 'speeding' ? styles.alertRed : styles.alertOrange,
          ]}>
            <Animated.View style={[styles.alertContent, { opacity: blinkAnim }]}>
              <Text style={styles.alertIcon}>{alertOverlay.type === 'speeding' ? '🚨' : '⚠️'}</Text>
              <Text style={styles.alertTitle}>
                {alertOverlay.type === 'speeding' ? t('alertOverspeedTitle') : t('alertAggressiveTitle')}
              </Text>
              <Text style={styles.alertMsg}>{alertOverlay.message}</Text>
              <Text style={styles.alertDismiss}>{t('tapToDismiss')}</Text>
            </Animated.View>
          </View>
        </TouchableWithoutFeedback>
      )}

      {showDriveTaskbar && (
        <SafeAreaView edges={['bottom']} style={[styles.driveTaskbar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          {driveTaskTabs.map((item) => {
            const active = item.key === 'navigation';
            return (
              <TouchableOpacity
                key={item.key}
                style={styles.driveTaskbarItem}
                onPress={() => openTaskTab(item.route)}
                activeOpacity={0.8}
              >
                <Ionicons name={item.icon as any} size={22} color={active ? colors.primary : colors.textSecondary} />
                <Text style={[styles.driveTaskbarLabel, { color: active ? colors.primary : colors.textSecondary }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </SafeAreaView>
      )}

      <Modal visible={!!driveSummary} transparent animationType="fade">
        <View style={styles.summaryOverlay}>
          <Animated.View
            style={[
              styles.summaryCard,
              {
                opacity: summaryAnim,
                transform: [{
                  scale: summaryAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.88, 1],
                  }),
                }],
              },
            ]}
          >
            <View style={[
              styles.summaryIcon,
              { backgroundColor: (driveSummary?.points ?? 0) >= 0 ? Colors.primary : Colors.danger },
            ]}>
              <Ionicons
                name={(driveSummary?.points ?? 0) >= 0 ? 'sparkles' : 'alert-circle'}
                size={30}
                color="#fff"
              />
            </View>
            <Text style={styles.summaryTitle}>
              {(driveSummary?.points ?? 0) >= 0 ? t('pointsEarned') : t('pointsDeducted')}
            </Text>
            <Text style={[
              styles.summaryPoints,
              { color: (driveSummary?.points ?? 0) >= 0 ? Colors.primary : Colors.danger },
            ]}>
              {`${(driveSummary?.points ?? 0) >= 0 ? '+' : ''}${driveSummary?.points ?? 0}`}
            </Text>
            <Text style={styles.summaryMessage}>
              {driveSummarySafetyMessage(
                driveSummary?.speedingEvents ?? 0,
                driveSummary?.aggressiveEvents ?? 0,
                i18n.language,
              )}
            </Text>
            <View style={styles.summaryGrid}>
              <MetricBlock value={formatTime(driveSummary?.duration ?? 0)} label={t('driveTime')} textColor="#111827" labelColor="#4B5563" />
              <MetricBlock value={`${(driveSummary?.distance ?? 0).toFixed(1)} km`} label={t('distance')} textColor="#111827" labelColor="#4B5563" />
              <MetricBlock value={`${driveSummary?.speedingEvents ?? 0}`} label={t('overspeedingEvents')} textColor="#111827" labelColor="#4B5563" />
              <MetricBlock value={`${driveSummary?.aggressiveEvents ?? 0}`} label={t('aggressiveEvents')} textColor="#111827" labelColor="#4B5563" />
            </View>
            <TouchableOpacity style={styles.summaryDoneBtn} onPress={closeDriveSummary}>
              <Text style={styles.summaryDoneText}>{t('done')}</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>

      {/* Emergency modal */}
      <Modal visible={showEmergency} transparent animationType="slide">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowEmergency(false)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('emergencyTitle')}</Text>
            {contacts.map((c) => (
              <TouchableOpacity key={c.id} style={styles.contactRow} onPress={() => callContact(c)}>
                <View style={[styles.avatar, c.isSystem && styles.systemAvatar]}>
                  <Text style={[styles.avatarText, c.isSystem && styles.systemAvatarText]}>{c.name[0].toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.contactName}>{c.name}</Text>
                  <Text style={styles.contactPhone}>{[c.phone, c.relation].filter(Boolean).join(' - ')}</Text>
                </View>
                <View style={[styles.callBtn, c.channel === 'phone' && styles.phoneCallBtn]}>
                  <Ionicons name={c.channel === 'phone' ? 'call' : 'logo-whatsapp'} size={20} color="#fff" />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function MetricBlock({
  value,
  label,
  color,
  textColor,
  labelColor,
}: {
  value: string;
  label: string;
  color?: string;
  textColor?: string;
  labelColor?: string;
}) {
  return (
    <View style={styles.metricBlock}>
      <Text style={[styles.bigNumber, textColor ? { color: textColor } : {}, color ? { color } : {}]}>{value}</Text>
      <Text style={[styles.metricLabel, labelColor ? { color: labelColor } : {}]}>{label}</Text>
    </View>
  );
}

function LsMetric({ value, label, sublabel, color }: {
  value: string; label: string; sublabel: string; color?: string;
}) {
  return (
    <View style={styles.lsMetricRow}>
      <Text style={[styles.lsMetricVal, color ? { color } : {}]}>
        {value}<Text style={styles.lsMetricUnit}> {label}</Text>
      </Text>
      <Text style={styles.lsMetricSub}>{sublabel}</Text>
    </View>
  );
}

function LaneGuide({ guidance, compact }: { guidance: LaneGuidance; compact: boolean }) {
  const arrows = Array.from({ length: Math.min(3, Math.max(1, guidance.count)) });
  const iconName = guidance.direction === 'right'
    ? 'arrow-forward'
    : guidance.direction === 'left'
      ? 'arrow-back'
      : 'arrow-up';
  return (
    <View style={[styles.laneGuide, compact && styles.laneGuideCompact]}>
      <View style={styles.laneArrowRow}>
        {arrows.map((_, index) => (
          <View key={index} style={[styles.laneArrowBox, styles.laneArrowBoxActive]}>
            <Ionicons
              name={iconName}
              size={compact ? 14 : 17}
              color={NAV_GREEN}
            />
          </View>
        ))}
      </View>
      <Text style={styles.laneGuideText} numberOfLines={1}>{guidance.text}</Text>
    </View>
  );
}

function NavCard({
  step, nextStep, distText, distMeters, eta, stepIdx, totalSteps,
  arrivalTime, isRerouting, destName, onClearDest, compact, floating = false, onShowAlt, altCount,
}: {
  step: NavStep | undefined;
  nextStep: NavStep | undefined;
  distText: string;
  distMeters?: number | null;
  eta: string | null;
  arrivalTime?: string | null;
  stepIdx: number;
  totalSteps: number;
  isRerouting: boolean;
  destName: string;
  onClearDest: () => void;
  compact: boolean;
  floating?: boolean;
  onShowAlt: () => void;
  altCount: number;
}) {
  const { t } = useTranslation();
  const iconSize     = floating ? 16 : compact ? 30 : 48;
  const arrowBoxSize = floating ? 28 : compact ? 50 : 66;
  const promoteUpcomingTurn = !!step && !!nextStep && isStraightLikeStep(step) && (distMeters ?? Infinity) < 1000;
  const mainStep = promoteUpcomingTurn ? nextStep : step;
  const secondaryStep = promoteUpcomingTurn ? undefined : nextStep;
  const iconInfo     = mainStep ? maneuverIconInfo(mainStep.maneuver, mainStep.instruction) : { name: 'arrow-up', rotate: 0 };
  const nextIconInfo = secondaryStep ? maneuverIconInfo(secondaryStep.maneuver, secondaryStep.instruction) : null;
  const showRerouteBanner = false && isRerouting;

  return (
    <View style={[styles.navCard, compact && styles.navCardCompact, floating && styles.navCardFloating]}>
      {showRerouteBanner && (
        <View style={styles.rerouteBanner}>
          <ActivityIndicator size="small" color="#fff" />
          <Text style={styles.rerouteText}>{t('rerouting')}</Text>
        </View>
      )}

      {mainStep ? (
        <View style={[styles.navMain, compact && { paddingVertical: 10, paddingHorizontal: 10 }, floating && styles.navMainFloating]}>
          <View style={[styles.navArrowBox, { width: arrowBoxSize, height: arrowBoxSize }]}>
            <Ionicons
              // @ts-ignore
              name={iconInfo.name}
              size={iconSize}
              color={NAV_GREEN}
              style={iconInfo.rotate !== 0
                ? { transform: [{ rotate: `${iconInfo.rotate}deg` }] }
                : undefined}
            />
          </View>
          <View style={styles.navTextBox}>
            <Text style={[styles.navDist, compact && { fontSize: 26 }, floating && styles.navDistFloating]} numberOfLines={1}>
              {distText}
            </Text>
            <Text style={[styles.navInstr, compact && { fontSize: 15, lineHeight: 20 }, floating && styles.navInstrFloating]} numberOfLines={2}>
              {mainStep.instruction}
            </Text>
          </View>
        </View>
      ) : (
        <View style={[styles.navMain, compact && { paddingVertical: 10 }, floating && styles.navMainFloating]}>
          <View style={[styles.navArrowBox, { width: arrowBoxSize, height: arrowBoxSize }]}>
            <Ionicons name="checkmark-circle" size={iconSize} color={NAV_GREEN} />
          </View>
          <View style={styles.navTextBox}>
            <Text style={[styles.navDist, compact && { fontSize: 22 }]}>{t('arrived')}</Text>
          </View>
        </View>
      )}

      {mainStep?.laneGuidance && !floating && <LaneGuide guidance={mainStep.laneGuidance} compact={compact} />}

      {!floating && secondaryStep && (
        <View style={styles.navNext}>
          <Text style={styles.navNextLabel}>{t('then')}  </Text>
          <Ionicons
            // @ts-ignore
            name={nextIconInfo?.name ?? 'arrow-up'}
            size={13}
            color="rgba(255,255,255,0.75)"
            style={nextIconInfo?.rotate
              ? { transform: [{ rotate: `${nextIconInfo.rotate}deg` }] }
              : undefined}
          />
          <Text style={styles.navNextText} numberOfLines={1}>  {secondaryStep.instruction}</Text>
        </View>
      )}

      {false && eta && !floating && (
        <View style={styles.navEtaRow}>
          <Ionicons name="time-outline" size={13} color="rgba(255,255,255,0.85)" />
          <Text style={styles.navEtaText}>{`${eta} ${t('remaining')}${arrivalTime ? ` | ${arrivalTime}` : ''}`}</Text>
          <Text style={styles.navStepCount}>{`${stepIdx + 1}/${totalSteps}`}</Text>
          {!floating && altCount > 0 && (
            <TouchableOpacity onPress={onShowAlt} style={styles.altBtn}>
              <Ionicons name="git-branch" size={13} color="rgba(255,255,255,0.9)" />
              <Text style={styles.altBtnText}>{`${altCount} alt`}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {!floating && (
        <View style={styles.navDestRow}>
          <Ionicons name="location" size={14} color="#EA4335" />
          <Text style={styles.navDestText} numberOfLines={1}>{destName}</Text>
          {altCount > 0 && (
            <TouchableOpacity onPress={onShowAlt} style={styles.altBtn}>
              <Ionicons name="git-branch" size={13} color="rgba(255,255,255,0.9)" />
              <Text style={styles.altBtnText}>{`${altCount} alt`}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={onClearDest} style={styles.changeDestBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="search" size={13} color="#FFFFFF" />
            <Text style={styles.changeDestText}>{t('changeDestinationShort')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },

  markerHalo: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: 'rgba(66,133,244,0.18)',
    justifyContent: 'center', alignItems: 'center',
  },
  markerCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#4285F4',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    elevation: 7, shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.28, shadowRadius: 6,
  },

  topBar:  { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
  navTopTestRow: {
    marginHorizontal: 8,
    marginTop: 6,
    marginBottom: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    zIndex: 2,
  },
  navTopTestBtn: {
    flexGrow: 1,
    flexBasis: '22%',
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  navTopTestText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  topCard: {
    flexDirection: 'row', margin: 8,
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.lg,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border, ...Shadow.card,
  },
  metricBlock: { flex: 1, alignItems: 'center' },
  div:         { width: 1, backgroundColor: Colors.border, marginVertical: 4 },
  bigNumber:   { fontSize: Typography.xl, fontWeight: '800', color: Colors.textPrimary },
  metricLabel: { fontSize: 10, color: Colors.textMuted, marginTop: 2, fontWeight: '500' },

  navCard: {
    margin: 8, backgroundColor: NAV_GREEN,
    borderRadius: Radius.lg, overflow: 'hidden', ...Shadow.card,
  },
  navCardCompact: { margin: 0, borderRadius: Radius.md },
  navCardFloating: { borderRadius: 10, minHeight: 64, maxHeight: 74, opacity: 0.96 },
  rerouteBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)', paddingVertical: 5, gap: 8,
  },
  rerouteText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  navMain: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 14, gap: 12, backgroundColor: NAV_GREEN,
  },
  navMainFloating: { paddingHorizontal: 7, paddingVertical: 7, gap: 6 },
  navArrowBox: {
    borderRadius: 12, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  navTextBox: { flex: 1 },
  navDist:    { fontSize: 34, fontWeight: '900', color: '#fff', lineHeight: 38 },
  navInstr:   { fontSize: 17, fontWeight: '700', color: 'rgba(255,255,255,0.96)', marginTop: 4, lineHeight: 23 },
  navDistFloating: { fontSize: 15, lineHeight: 17 },
  navInstrFloating: { fontSize: 9, lineHeight: 11, marginTop: 1 },
  laneGuide: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(0,0,0,0.18)', paddingHorizontal: 14, paddingVertical: 8,
  },
  laneGuideCompact: { paddingHorizontal: 10, paddingVertical: 6, gap: 8 },
  laneArrowRow: { flexDirection: 'row', gap: 5 },
  laneArrowBox: {
    width: 26, height: 28, borderRadius: 7,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  laneArrowBoxActive: { backgroundColor: '#FFFFFF' },
  laneGuideText: { flex: 1, color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: '800' },
  navNext: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: NAV_GREEN_DARK, paddingHorizontal: 14, paddingVertical: 7,
  },
  navNextLabel: { color: 'rgba(255,255,255,0.78)', fontSize: 13, fontWeight: '800' },
  navNextText:  { flex: 1, color: 'rgba(255,255,255,0.82)', fontSize: 13, fontWeight: '600' },
  navEtaRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: NAV_GREEN_DARK, paddingHorizontal: 14, paddingVertical: 6,
  },
  navEtaText:   { flex: 1, color: 'rgba(255,255,255,0.94)', fontSize: 13, fontWeight: '700' },
  navStepCount: { color: 'rgba(255,255,255,0.55)', fontSize: 11 },
  altBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  altBtnText: { color: 'rgba(255,255,255,0.9)', fontSize: 11, fontWeight: '700' },
  navDestRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(0,0,0,0.22)', paddingHorizontal: 14, paddingVertical: 10,
  },
  navDestText: { flex: 1, color: 'rgba(255,255,255,0.92)', fontSize: 15, fontWeight: '800' },
  changeDestBtn: {
    minHeight: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  changeDestText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },

  altPanel: {
    marginHorizontal: 8, borderRadius: Radius.md,
    elevation: 6, shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.15, shadowRadius: 8, overflow: 'hidden',
  },
  altRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border,
  },
  altRowActive: { backgroundColor: 'rgba(66,133,244,0.08)' },
  altLabel: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary },
  altSub:   { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  altTime:  { fontSize: 14, fontWeight: '800', color: Colors.textPrimary, marginLeft: 8 },

  speedChip: {
    position: 'absolute', zIndex: 10, backgroundColor: '#FFFFFF',
    width: 64, height: 64, borderRadius: 32,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  speedChipNum:  { fontSize: 22, fontWeight: '900', color: '#202124' },
  speedChipUnit: { fontSize: 10, color: '#5F6368', fontWeight: '600' },
  pipHud: {
    position: 'absolute',
    left: 6,
    right: 6,
    top: 6,
    bottom: 6,
    zIndex: 40,
  },
  pipNavWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '43%',
  },

  relockBtn: {
    position: 'absolute', zIndex: 30, backgroundColor: '#FFFFFF',
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 }, elevation: 6,
  },
  mapLoadingPill: {
    position: 'absolute',
    top: 110,
    alignSelf: 'center',
    zIndex: 12,
    minHeight: 38,
    borderRadius: 19,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  mapLoadingText: {
    fontSize: Typography.sm,
    fontWeight: '800',
  },
  driveTaskbar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 22,
    borderTopWidth: 1,
    minHeight: 68,
    paddingTop: 7,
    paddingHorizontal: 4,
    flexDirection: 'row',
  },
  driveTaskbarItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 0,
  },
  driveTaskbarLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0,
  },
  voiceTestBtn: {
    position: 'absolute',
    right: 16,
    bottom: 82,
    zIndex: 24,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  voiceTestText: {
    fontSize: Typography.sm,
    fontWeight: '900',
  },

  searchFloatBtn: {
    position: 'absolute', left: 16, right: 16,
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border, zIndex: 10,
  },
  searchFloatTop: {
    top: 56,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  searchFloatText: { color: Colors.textMuted, fontSize: Typography.md, flex: 1 },

  bottomBar: {
    position: 'absolute', bottom: 2, left: 6, right: 6,
    paddingHorizontal: 0, paddingTop: 0, gap: 10, zIndex: 10,
    backgroundColor: 'transparent',
  },
  navBottomSummary: {
    minHeight: 60,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  navBottomTimeBox: { flex: 1 },
  navBottomTime: {
    color: '#202124',
    fontSize: 19,
    fontWeight: '900',
    lineHeight: 22,
  },
  navBottomLabel: {
    color: '#5F6368',
    fontSize: 10,
    fontWeight: '800',
    marginTop: 2,
    textTransform: 'uppercase',
  },
  navBottomCloseBtn: {
    minWidth: 72,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 10,
  },
  navBottomCloseText: {
    color: '#202124',
    fontSize: 12,
    fontWeight: '900',
  },
  navSafetyToast: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 32,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  navSafetyToastRed: { backgroundColor: '#DC2626' },
  navSafetyToastAmber: { backgroundColor: '#D97706' },
  navSafetyToastGreen: { backgroundColor: '#14804A' },
  navSafetyToastTeal: { backgroundColor: '#0F766E' },
  navSafetyToastIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSafetyToastTextBox: { flex: 1, minWidth: 0 },
  navSafetyToastTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 25,
  },
  navSafetyToastMessage: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
    marginTop: 7,
  },
  navSafetyToastClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSafetyToastProgressTrack: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 12,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  navSafetyToastProgressFill: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.86)',
  },
  testAlarmRow: {
    flexDirection: 'row',
    gap: 8,
  },
  testAlarmBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  testAlarmBtnSmall: {
    minHeight: 32,
    paddingHorizontal: 4,
    gap: 3,
  },
  testAlarmIconBtn: {
    flexGrow: 1,
    flexBasis: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testAlarmText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '900',
    textAlign: 'center',
  },
  testAlarmTextSmall: {
    fontSize: 9,
  },
  lsTopTestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginHorizontal: 0,
  },
  emergencyBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.danger, borderRadius: Radius.md, paddingVertical: 12, gap: 8,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)',
  },
  emergencyBtnIcon: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  emergencyFloat: {
    position: 'absolute',
    left: 16,
    bottom: 74,
    width: 104,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 10,
    backgroundColor: Colors.danger,
    zIndex: 18,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 7,
  },
  emergencyFloatIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emergencyFloatKicker: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 9,
    fontWeight: '900',
    lineHeight: 11,
    textTransform: 'uppercase',
  },
  emergencyFloatText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0,
  },
  endBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.md, paddingVertical: 14, gap: 8,
    borderWidth: 1, borderColor: Colors.border,
  },
  disabledBtn: { opacity: 0.55 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: Typography.md },

  lsWrapper:  { position: 'absolute', top: 0, left: 0, bottom: 0, zIndex: 20 },
  lsSidebar: {
    width: 280, backgroundColor: 'transparent',
    paddingHorizontal: 8, paddingVertical: 8,
    borderRightWidth: 0, flex: 1, gap: 6,
  },
  lsMetricsCard: {
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.md,
    padding: 10, borderWidth: 1, borderColor: Colors.border,
    flexDirection: 'row', flexWrap: 'wrap', gap: 4,
  },
  lsMetricRow:  { width: '48%' },
  lsMetricVal:  { fontSize: 18, fontWeight: '800', color: Colors.textPrimary },
  lsMetricUnit: { fontSize: 11, fontWeight: '500', color: Colors.textMuted },
  lsMetricSub:  { fontSize: 10, color: Colors.textMuted, marginTop: 1 },
  lsSpeedChip: {
    backgroundColor: '#FFFFFF',
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginLeft: 8,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  lsSearchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.md,
    padding: 10, borderWidth: 1, borderColor: Colors.border,
  },
  lsSafetyToast: {
    minHeight: 92,
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  lsSafetyToastTextBox: { flex: 1, minWidth: 0 },
  lsSafetyToastTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    lineHeight: 17,
  },
  lsSafetyToastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 17,
    marginTop: 3,
  },
  lsSafetyToastClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lsButtons: { gap: 6 },
  lsBottomSummary: {
    position: 'absolute',
    left: 288,
    bottom: 8,
    width: 372,
    minHeight: 58,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 12,
    zIndex: 26,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 7,
  },
  lsEmergencyFloat: {
    position: 'absolute', right: 18, bottom: 18, zIndex: 30,
    width: 104, height: 48, borderRadius: 24,
    backgroundColor: Colors.danger,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
    paddingHorizontal: 12,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.82)',
    shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  readinessFeedbackLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 86,
    zIndex: 44,
    paddingHorizontal: 14,
  },
  readinessFeedbackSheet: {
    borderRadius: 22,
    borderWidth: 2,
    padding: 10,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  readinessFeedbackClose: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 3,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readinessScoreCard: {
    minHeight: 150,
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  readinessGauge: {
    width: 126,
    height: 126,
    borderRadius: 63,
    borderWidth: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  readinessGaugeArc: {
    position: 'absolute',
    width: 126,
    height: 126,
    borderRadius: 63,
    borderWidth: 12,
    borderRightColor: 'transparent',
    borderBottomColor: 'transparent',
    transform: [{ rotate: '-28deg' }],
  },
  readinessGaugeValue: {
    fontSize: 48,
    fontWeight: '900',
    lineHeight: 54,
  },
  readinessGaugeTotal: {
    color: '#6B7280',
    fontSize: 21,
    fontWeight: '800',
    marginTop: -4,
  },
  readinessScoreCopy: { flex: 1, minWidth: 0, paddingRight: 26 },
  readinessBadge: {
    alignSelf: 'flex-start',
    minHeight: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 8,
  },
  readinessBadgeText: { fontSize: 12, fontWeight: '900' },
  readinessScoreTitle: {
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 27,
    marginBottom: 7,
  },
  readinessScoreMessage: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  readinessFamilyCard: {
    minHeight: 118,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    overflow: 'hidden',
  },
  familyIllustration: {
    width: 132,
    backgroundColor: '#EFF8F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  familyGlow: {
    position: 'absolute',
    width: 112,
    height: 74,
    borderRadius: 36,
    backgroundColor: '#DCEFE2',
    bottom: 18,
  },
  familyHead: { position: 'absolute', borderRadius: 99, backgroundColor: '#FFD9B0', borderWidth: 2, borderColor: '#132238' },
  familyBody: { position: 'absolute', borderRadius: 14 },
  familyHeadDad: { width: 30, height: 30, left: 35, top: 28 },
  familyBodyDad: { width: 42, height: 48, left: 28, top: 57, backgroundColor: '#2F855A' },
  familyHeadMom: { width: 28, height: 28, right: 34, top: 32 },
  familyBodyMom: { width: 40, height: 46, right: 27, top: 60, backgroundColor: '#F2C94C' },
  familyHeadChild: { width: 24, height: 24, left: 56, top: 50 },
  familyBodyChild: { width: 36, height: 40, left: 50, top: 73, backgroundColor: '#C05621' },
  familyCopy: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    justifyContent: 'center',
  },
  familyHeart: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  familyTitle: {
    color: '#0F172A',
    fontSize: 19,
    fontWeight: '900',
    lineHeight: 23,
  },
  familyMessage: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    marginTop: 6,
  },

  searchPanel: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: Colors.background, zIndex: 50, paddingTop: 60,
  },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', margin: 12,
    backgroundColor: Colors.surfaceElevated, borderRadius: Radius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border,
  },
  searchInput:    { flex: 1, color: Colors.textPrimary, fontSize: Typography.md },
  voiceSearchBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
    backgroundColor: 'rgba(0,230,118,0.12)',
  },
  suggestionList: { marginHorizontal: 12 },
  recentSearchBlock: { marginHorizontal: 12, marginTop: 8 },
  recentSearchTitle: {
    color: Colors.textMuted,
    fontSize: Typography.xs,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  suggestionItem: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  suggestionText: { flex: 1, color: Colors.textPrimary, fontSize: Typography.sm },
  noResults: { textAlign: 'center', color: Colors.textMuted, fontSize: Typography.sm, marginTop: 32 },

  readinessOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'flex-end',
  },
  readinessCard: {
    backgroundColor: Colors.surfaceElevated,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    paddingBottom: 38,
    gap: 10,
  },
  readinessTitle: {
    color: Colors.textPrimary,
    fontSize: Typography.xl,
    fontWeight: '900',
  },
  readinessDestination: {
    color: Colors.textMuted,
    fontSize: Typography.sm,
    fontWeight: '700',
    marginBottom: 4,
  },
  readinessQuestion: {
    color: Colors.textPrimary,
    fontSize: Typography.sm,
    fontWeight: '900',
    marginTop: 8,
  },
  sleepinessGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  sleepinessChoice: {
    width: '31.6%',
    minHeight: 82,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  sleepinessEmoji: { fontSize: 22, marginBottom: 3 },
  sleepinessNumber: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 19,
  },
  sleepinessLabel: {
    color: Colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
    marginTop: 1,
    textAlign: 'center',
    minHeight: 24,
  },
  emojiRow: { flexDirection: 'row', gap: 8 },
  emojiChoice: {
    flex: 1,
    minHeight: 82,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  emojiChoiceSelected: {
    borderColor: Colors.primary,
    backgroundColor: 'rgba(0,230,118,0.16)',
  },
  emojiIcon: { fontSize: 24, marginBottom: 4 },
  emojiLabel: {
    color: Colors.textMuted,
    fontSize: Typography.xs,
    fontWeight: '800',
    textAlign: 'center',
  },
  emojiLabelSelected: { color: Colors.primary },
  choiceDeduction: {
    color: Colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    marginTop: 4,
  },
  readinessActions: { flexDirection: 'row', gap: 10, marginTop: Spacing.md },
  readinessCancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  readinessCancelText: { color: Colors.textSecondary, fontSize: Typography.md, fontWeight: '900' },
  readinessStartBtn: {
    flex: 1.4,
    minHeight: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  readinessStartText: { color: Colors.textOnPrimary, fontSize: Typography.md, fontWeight: '900' },

  highRiskOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'flex-end',
  },
  highRiskCard: {
    backgroundColor: '#B91C1C',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 34,
    minHeight: 280,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  highRiskIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  highRiskTitle: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '900',
    lineHeight: 27,
  },
  highRiskScore: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 16,
    fontWeight: '900',
  },
  highRiskMessage: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 20,
  },
  highRiskNudge: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  highRiskActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  highRiskRestBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  highRiskStartBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7F1D1D',
  },
  highRiskRestText: { color: '#FFFFFF', fontSize: Typography.sm, fontWeight: '900' },
  highRiskStartText: { color: '#FFFFFF', fontSize: Typography.sm, fontWeight: '900' },

  alertOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    zIndex: 999, justifyContent: 'center', alignItems: 'center',
  },
  alertRed:    { backgroundColor: 'rgba(220,38,38,0.95)' },
  alertOrange: { backgroundColor: 'rgba(217,119,6,0.95)' },
  alertContent: { alignItems: 'center', paddingHorizontal: 40 },
  alertIcon:    { fontSize: 80, marginBottom: 20 },
  alertTitle: {
    fontSize: 36, fontWeight: '900', color: '#fff',
    textAlign: 'center', marginBottom: 16, letterSpacing: 1,
  },
  alertMsg: {
    fontSize: 20, color: '#fff', textAlign: 'center',
    fontWeight: '600', marginBottom: 40, lineHeight: 28,
  },
  alertDismiss: { fontSize: 14, color: 'rgba(255,255,255,0.7)', textAlign: 'center' },

  summaryOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.76)',
    alignItems: 'center', justifyContent: 'center', padding: Spacing.xl,
  },
  summaryCard: {
    width: '100%', maxWidth: 380,
    backgroundColor: '#FFFFFF', borderRadius: Radius.xl,
    padding: Spacing.xl, alignItems: 'center', ...Shadow.card,
  },
  summaryIcon: {
    width: 64, height: 64, borderRadius: 32,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md,
  },
  summaryTitle: { fontSize: Typography.lg, fontWeight: '800', color: '#202124' },
  summaryPoints: { fontSize: 54, fontWeight: '900', marginVertical: Spacing.sm },
  summaryMessage: {
    color: '#4B5563',
    fontSize: Typography.sm,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: Spacing.md,
  },
  summaryGrid: {
    width: '100%', flexDirection: 'row', flexWrap: 'wrap',
    borderRadius: Radius.md, backgroundColor: '#F3F4F6',
    padding: Spacing.sm, rowGap: Spacing.sm, marginTop: Spacing.sm,
  },
  summaryDoneBtn: {
    width: '100%', backgroundColor: NAV_GREEN, borderRadius: Radius.md,
    paddingVertical: Spacing.lg, alignItems: 'center', marginTop: Spacing.lg,
  },
  summaryDoneText: { color: '#fff', fontWeight: '900', fontSize: Typography.md },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: Colors.surfaceElevated,
    borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    padding: Spacing.xl, paddingBottom: 48,
  },
  modalTitle: { fontSize: Typography.xl, fontWeight: '800', color: Colors.textPrimary, marginBottom: Spacing.lg },
  contactRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.dangerLight, alignItems: 'center', justifyContent: 'center',
  },
  avatarText:   { color: Colors.danger, fontWeight: '700', fontSize: Typography.lg },
  systemAvatar: { backgroundColor: Colors.warningLight },
  systemAvatarText: { color: Colors.warning },
  contactName:  { fontSize: Typography.md, fontWeight: '600', color: Colors.textPrimary },
  contactPhone: { fontSize: Typography.sm, color: Colors.textSecondary },
  callBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.danger, alignItems: 'center', justifyContent: 'center',
  },
  phoneCallBtn: { backgroundColor: Colors.warning },
});
