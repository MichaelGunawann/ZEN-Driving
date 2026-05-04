// app/drive.tsx — Active Drive Screen
// ✅ Google Maps-style navigation UI
// ✅ Blue route polyline (Google Maps blue)
// ✅ Green nav card (Google Maps green)
// ✅ Proper turn arrow icons
// ✅ Google Maps-style recenter button

import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Alert, Linking, Modal, TextInput, FlatList,
  ActivityIndicator, Keyboard, TouchableWithoutFeedback,
  Vibration, useWindowDimensions, Platform,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import * as ScreenOrientation from 'expo-screen-orientation';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useStore } from '../hooks/useStore';
import { useGPS } from '../hooks/useGPS';
import { saveDriveSession } from '../services/firebase';
import { Colors, Spacing, Radius, Shadow, Typography } from '../constants/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

const GOOGLE_API_KEY = 'AIzaSyAchrVFHqvQ31O_fymphUUM7D16mAIRjs4';
const REROUTE_THRESHOLD_M = 50;
const STEP_ADVANCE_M = 30;
const AUTO_RELOCK_MS = 5000;

// ── Google Maps exact colors ──────────────────────────────────────────────────
const ROUTE_BLUE        = '#4285F4';   // Google Maps route blue
const ROUTE_BLUE_CASING = '#FFFFFF';   // white border under the blue
const NAV_GREEN         = '#1E8E3E';   // Google Maps nav card green
const NAV_GREEN_DARK    = '#137333';   // darker green for sub-rows
const SPEED_CHIP_BG     = '#FFFFFF';
const RECENTER_BG       = '#FFFFFF';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function decodePolyline(encoded: string) {
  const pts: { latitude: number; longitude: number }[] = [];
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
  const aa = s1 * s1 + Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * s2 * s2;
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
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function fmtDist(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

// ── Maneuver → Ionicons mapping (Google Maps style) ───────────────────────────
// Returns { name, rotate } where rotate is degrees applied via transform
function maneuverIconInfo(m: string | undefined): { name: string; rotate: number } {
  if (!m) return { name: 'arrow-up', rotate: 0 };
  const s = m.toLowerCase();
  // Straight / keep straight
  if (s === 'straight' || s === 'keep-straight' || s === 'continue')
    return { name: 'arrow-up', rotate: 0 };
  // Sharp right → arrow-up rotated 135°
  if (s === 'turn-sharp-right')   return { name: 'arrow-up', rotate: 135 };
  // Normal right → arrow-up rotated 90°
  if (s === 'turn-right' || s === 'ramp-right')
    return { name: 'arrow-up', rotate: 90 };
  // Slight right → arrow-up rotated 45°
  if (s === 'turn-slight-right')  return { name: 'arrow-up', rotate: 45 };
  // Sharp left → arrow-up rotated -135°
  if (s === 'turn-sharp-left')    return { name: 'arrow-up', rotate: -135 };
  // Normal left → arrow-up rotated -90°
  if (s === 'turn-left' || s === 'ramp-left')
    return { name: 'arrow-up', rotate: -90 };
  // Slight left → arrow-up rotated -45°
  if (s === 'turn-slight-left')   return { name: 'arrow-up', rotate: -45 };
  // U-turns
  if (s.includes('uturn-right'))  return { name: 'arrow-up', rotate: 180 };
  if (s.includes('uturn-left'))   return { name: 'arrow-up', rotate: 180 };
  // Roundabout
  if (s.includes('roundabout'))   return { name: 'refresh', rotate: 0 };
  // Merge / fork
  if (s.includes('merge') || s.includes('fork-right'))
    return { name: 'git-merge', rotate: 0 };
  if (s.includes('fork-left'))    return { name: 'git-merge', rotate: 0 };
  // Destination / ferry
  if (s.includes('destination'))  return { name: 'flag', rotate: 0 };
  if (s.includes('ferry'))        return { name: 'boat', rotate: 0 };
  return { name: 'arrow-up', rotate: 0 };
}

// ─── Types ───────────────────────────────────────────────────────────────────

type LatLng = { latitude: number; longitude: number };
type Suggestion = { place_id: string; description: string };
type NavStep = {
  instruction: string;
  maneuver: string;
  distanceText: string;
  distanceValue: number;
  endLocation: LatLng;
};
type Dest = LatLng & { name: string };

// ─── Main Component ──────────────────────────────────────────────────────────

export default function DriveScreen() {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const user  = useStore((s) => s.user);
  const drive = useStore((s) => s.drive);
  const { startDrive, endDrive } = useStore();
  const contacts = useStore((s) => s.emergencyContacts);
  useGPS();

  const mapRef = useRef<MapView>(null);
  const [region, setRegion]               = useState<any>(null);
  const [currentLocation, setCurrentLocation] = useState<LatLng | null>(null);
  const [elapsed, setElapsed]             = useState(0);
  const [showEmergency, setShowEmergency] = useState(false);
  const [alertOverlay, setAlertOverlay]   = useState<{
    visible: boolean; message: string; type: 'speeding' | 'aggressive' | null;
  }>({ visible: false, message: '', type: null });

  const timerRef         = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevSpeedingRef  = useRef(0);
  const prevAggressiveRef = useRef(0);

  // Navigation state
  const [searchQuery, setSearchQuery]       = useState('');
  const [suggestions, setSuggestions]       = useState<Suggestion[]>([]);
  const [searchLoading, setSearchLoading]   = useState(false);
  const [routeCoords, setRouteCoords]       = useState<LatLng[]>([]);
  const [destination, setDestination]       = useState<Dest | null>(null);
  const [navSteps, setNavSteps]             = useState<NavStep[]>([]);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [eta, setEta]                       = useState<string | null>(null);
  const [showSearch, setShowSearch]         = useState(false);
  const [isRerouting, setIsRerouting]       = useState(false);
  const [cameraLocked, setCameraLocked]     = useState(true);

  // Refs (stale-closure guards)
  const destRef         = useRef<Dest | null>(null);
  const routeRef        = useRef<LatLng[]>([]);
  const isReroutingRef  = useRef(false);
  const stepsRef        = useRef<NavStep[]>([]);
  const stepIdxRef      = useRef(0);
  const cameraLockedRef = useRef(true);
  const locRef          = useRef<LatLng | null>(null);
  const searchDebounce  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rerouteTimeout  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const relockTimeout   = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { destRef.current        = destination;     }, [destination]);
  useEffect(() => { routeRef.current       = routeCoords;     }, [routeCoords]);
  useEffect(() => { isReroutingRef.current = isRerouting;     }, [isRerouting]);
  useEffect(() => { stepsRef.current       = navSteps;        }, [navSteps]);
  useEffect(() => { stepIdxRef.current     = currentStepIdx;  }, [currentStepIdx]);
  useEffect(() => { cameraLockedRef.current = cameraLocked;   }, [cameraLocked]);

  // ── Mount ──
  useEffect(() => {
    ScreenOrientation.unlockAsync();
    startDrive();
    timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    Location.getCurrentPositionAsync({}).then((loc) => {
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      setCurrentLocation(coords);
      locRef.current = coords;
      setRegion({ ...coords, latitudeDelta: 0.005, longitudeDelta: 0.005 });
    });
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      if (timerRef.current)    clearInterval(timerRef.current);
      if (rerouteTimeout.current) clearTimeout(rerouteTimeout.current);
      if (relockTimeout.current)  clearTimeout(relockTimeout.current);
    };
  }, []);

  // ── GPS tick → camera ──
  useEffect(() => {
    if (drive.route.length === 0) return;
    const last   = drive.route[drive.route.length - 1];
    const coords: LatLng = { latitude: last.latitude, longitude: last.longitude };
    setCurrentLocation(coords);
    locRef.current = coords;

    if (!cameraLockedRef.current) return;

    const dest    = destRef.current;
    const steps   = stepsRef.current;
    const stepIdx = stepIdxRef.current;

    if (dest && steps.length > 0) {
      const step = steps[stepIdx];
      const hdg  = step ? getBearing(coords, step.endLocation) : 0;
      mapRef.current?.animateCamera(
        { center: coords, heading: hdg, pitch: 55, zoom: 18 },
        { duration: 700 }
      );
      // Advance step
      if (step && distM(coords, step.endLocation) < STEP_ADVANCE_M && stepIdx < steps.length - 1) {
        const next = stepIdx + 1;
        setCurrentStepIdx(next);
        stepIdxRef.current = next;
      }
      // Reroute check
      const poly = routeRef.current;
      if (poly.length > 0 && distToPolyline(coords, poly) > REROUTE_THRESHOLD_M && !isReroutingRef.current) {
        if (rerouteTimeout.current) clearTimeout(rerouteTimeout.current);
        rerouteTimeout.current = setTimeout(() => {
          const loc = locRef.current;
          const d   = destRef.current;
          if (loc && d && distToPolyline(loc, routeRef.current) > REROUTE_THRESHOLD_M) {
            fetchRouteFrom(d, loc);
          }
        }, 3000);
      }
    } else {
      mapRef.current?.animateCamera({ center: coords, pitch: 0, zoom: 16 }, { duration: 600 });
    }
  }, [drive.route.length]);

  // ── Alerts ──
  useEffect(() => {
    if (drive.speedingEvents > prevSpeedingRef.current) {
      prevSpeedingRef.current = drive.speedingEvents;
      triggerAlert('Slow down immediately!', 'speeding');
    }
  }, [drive.speedingEvents]);

  useEffect(() => {
    if (drive.aggressiveEvents > prevAggressiveRef.current) {
      prevAggressiveRef.current = drive.aggressiveEvents;
      triggerAlert('Drive calmly and safely!', 'aggressive');
    }
  }, [drive.aggressiveEvents]);

  const triggerAlert = (message: string, type: 'speeding' | 'aggressive') => {
    Vibration.vibrate([0, 500, 200, 500, 200, 500]);
    setAlertOverlay({ visible: true, message, type });
  };
  const dismissAlert = () => {
    Vibration.cancel();
    setAlertOverlay({ visible: false, message: '', type: null });
  };

  // ── Camera lock/unlock ──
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
    // Snap camera back immediately
    if (locRef.current) {
      const dest   = destRef.current;
      const steps  = stepsRef.current;
      const idx    = stepIdxRef.current;
      if (dest && steps.length > 0) {
        const step = steps[idx];
        const hdg  = step ? getBearing(locRef.current, step.endLocation) : 0;
        mapRef.current?.animateCamera(
          { center: locRef.current, heading: hdg, pitch: 55, zoom: 18 },
          { duration: 500 }
        );
      } else {
        mapRef.current?.animateCamera(
          { center: locRef.current, pitch: 0, zoom: 16 },
          { duration: 500 }
        );
      }
    }
  };

  // ── Search ──
  const fetchSuggestions = async (text: string) => {
    if (text.length < 3) { setSuggestions([]); return; }
    setSearchLoading(true);
    try {
      const loc = currentLocation
        ? `&location=${currentLocation.latitude},${currentLocation.longitude}&radius=50000` : '';
      const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(text)}${loc}&key=${GOOGLE_API_KEY}`;
      const data = await (await fetch(url)).json();
      setSuggestions(data.predictions || []);
    } catch { setSuggestions([]); }
    setSearchLoading(false);
  };

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
    searchDebounce.current = setTimeout(() => fetchSuggestions(text), 400);
  };

  const selectDestination = async (item: Suggestion) => {
    Keyboard.dismiss();
    setSuggestions([]);
    setSearchQuery(item.description);
    setShowSearch(false);
    try {
      const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${item.place_id}&fields=geometry&key=${GOOGLE_API_KEY}`;
      const data = await (await fetch(url)).json();
      const loc  = data.result.geometry.location;
      const dest: Dest = { latitude: loc.lat, longitude: loc.lng, name: item.description };
      setDestination(dest);
      destRef.current = dest;
      handleRelockCamera();
      fetchRouteFrom(dest, currentLocation);
    } catch { Alert.alert('Error', 'Could not get destination.'); }
  };

  const fetchRouteFrom = async (dest: Dest, from: LatLng | null) => {
    if (!from) return;
    setIsRerouting(true);
    isReroutingRef.current = true;
    try {
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${from.latitude},${from.longitude}&destination=${dest.latitude},${dest.longitude}&mode=driving&key=${GOOGLE_API_KEY}`;
      const data = await (await fetch(url)).json();
      if (!data.routes?.length) {
        Alert.alert('No route found');
        setIsRerouting(false); isReroutingRef.current = false; return;
      }
      const route = data.routes[0];
      const pts   = decodePolyline(route.overview_polyline.points);
      setRouteCoords(pts);
      routeRef.current = pts;
      const leg = route.legs[0];
      setEta(leg.duration.text);
      setCurrentStepIdx(0);
      stepIdxRef.current = 0;
      const steps: NavStep[] = leg.steps.map((s: any) => ({
        instruction:   s.html_instructions.replace(/<[^>]+>/g, ''),
        maneuver:      s.maneuver || '',
        distanceText:  s.distance?.text ?? '',
        distanceValue: s.distance?.value ?? 0,
        endLocation:   { latitude: s.end_location.lat, longitude: s.end_location.lng },
      }));
      setNavSteps(steps);
      stepsRef.current = steps;
    } catch { Alert.alert('Error', 'Could not fetch route.'); }
    setIsRerouting(false);
    isReroutingRef.current = false;
  };

  const clearRoute = () => {
    setDestination(null); setRouteCoords([]); setNavSteps([]);
    setCurrentStepIdx(0); setEta(null); setSearchQuery('');
    routeRef.current = []; stepsRef.current = []; stepIdxRef.current = 0;
    destRef.current  = null;
  };

  const handleEndDrive = () => {
    Alert.alert('End Drive?', 'Are you sure?', [
      { text: 'Continue', style: 'cancel' },
      {
        text: 'End Trip', style: 'destructive',
        onPress: async () => {
          if (timerRef.current) clearInterval(timerRef.current);
          const session = endDrive();
          if (user) await saveDriveSession(user.uid, session).catch(() => {});
          router.replace('/(tabs)/home');
        },
      },
    ]);
  };

  const callContact = (phone: string) => {
    Linking.openURL(`tel:${phone}`);
    setShowEmergency(false);
  };

  // Derived
  const scoreColor    = drive.score >= 80 ? Colors.primary : drive.score >= 50 ? Colors.warning : Colors.danger;
  const currentStep   = navSteps[currentStepIdx];
  const nextStep      = navSteps[currentStepIdx + 1];
  const distToStep    = currentStep && currentLocation ? distM(currentLocation, currentStep.endLocation) : null;
  const distToStepTxt = distToStep != null ? fmtDist(distToStep) : (currentStep?.distanceText ?? '');

  // ─── RENDER ─────────────────────────────────────────────────────────────────
  return (
    <View style={styles.container}>

      {/* ── MAP ── */}
      {region && (
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_GOOGLE}
          initialRegion={region}
          showsUserLocation
          showsMyLocationButton={false}
          showsTraffic
          customMapStyle={darkMapStyle}
          onPanDrag={handleMapPanDrag}
        >
          {/* Driven path (faint green trail) */}
          {drive.route.length > 1 && (
            <Polyline
              coordinates={drive.route}
              strokeColor="rgba(52,168,83,0.55)"
              strokeWidth={4}
              
              lineCap="round"
              lineJoin="round"
            />
          )}

          {/* ✅ Navigation route — Google Maps blue, thick, solid, NO dots */}
          {routeCoords.length > 1 && (
            <>
              {/* Dark casing (outermost) */}
              <Polyline
                coordinates={routeCoords}
                strokeColor="rgba(0,0,0,0.35)"
                strokeWidth={18}
                
                lineCap="round"
                lineJoin="round"
              />
              {/* White border */}
              <Polyline
                coordinates={routeCoords}
                strokeColor={ROUTE_BLUE_CASING}
                strokeWidth={14}
                
                lineCap="round"
                lineJoin="round"
              />
              {/* Blue fill */}
              <Polyline
                coordinates={routeCoords}
                strokeColor={ROUTE_BLUE}
                strokeWidth={9}
                
                lineCap="round"
                lineJoin="round"
              />
            </>
          )}

          {destination && (
            <Marker coordinate={destination} title={destination.name} pinColor="#EA4335" />
          )}
        </MapView>
      )}

      {/* ✅ Google Maps-style recenter / locate button */}
      {!cameraLocked && (
        <TouchableOpacity
          style={[
            styles.relockBtn,
            isLandscape
              ? { bottom: 100, right: 16 }
              : { bottom: 170, right: 16 },
          ]}
          onPress={handleRelockCamera}
          activeOpacity={0.85}
        >
          {/* Outer ring (Google Maps uses a subtle shadow + white bg) */}
          <Ionicons name="locate" size={22} color="#1A73E8" />
        </TouchableOpacity>
      )}

      {/* ══════════════════════════════════════════
          PORTRAIT LAYOUT
      ══════════════════════════════════════════ */}
      {!isLandscape && (
        <>
          {/* Metrics bar (free drive) */}
          {!destination && (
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

          {/* ✅ Nav card portrait */}
          {destination && (
            <SafeAreaView edges={['top']} style={styles.topBar}>
              <NavCard
                step={currentStep}
                nextStep={nextStep}
                distText={distToStepTxt}
                eta={eta}
                stepIdx={currentStepIdx}
                totalSteps={navSteps.length}
                isRerouting={isRerouting}
                destName={destination.name}
                onClearDest={clearRoute}
                compact={false}
              />
            </SafeAreaView>
          )}

          {/* Speed chip (nav mode only) — Google Maps white box style */}
          {destination && (
            <View style={[styles.speedChip, { bottom: 150, left: 16 }]}>
              <Text style={styles.speedChipNum}>{drive.currentSpeed}</Text>
              <Text style={styles.speedChipUnit}>km/h</Text>
            </View>
          )}

          {/* Search float button */}
          {!destination && !showSearch && (
            <TouchableOpacity
              style={[styles.searchFloatBtn, { bottom: 140 }]}
              onPress={() => setShowSearch(true)}
            >
              <Ionicons name="search" size={18} color={Colors.textPrimary} />
              <Text style={styles.searchFloatText}>Search destination...</Text>
            </TouchableOpacity>
          )}

          {/* Bottom controls */}
          <View style={[styles.bottomBar, { paddingBottom: 40 }]}>
            {contacts.length > 0 && (
              <TouchableOpacity style={styles.emergencyBtn} onPress={() => setShowEmergency(true)}>
                <Ionicons name="call" size={20} color="#fff" />
                <Text style={styles.btnText}>{t('callEmergency')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.endBtn} onPress={handleEndDrive}>
              <Ionicons name="stop-circle" size={22} color="#fff" />
              <Text style={styles.btnText}>{t('endDrive')}</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* ══════════════════════════════════════════
          LANDSCAPE LAYOUT
      ══════════════════════════════════════════ */}
      {isLandscape && (
        <SafeAreaView edges={['left', 'top', 'bottom']} style={styles.lsWrapper}>
          <View style={styles.lsSidebar}>

            {/* Metrics (free drive) */}
            {!destination && (
              <View style={styles.lsMetricsCard}>
                <LsMetric value={`${drive.currentSpeed}`} label="km/h" sublabel={t('speed')} color={undefined} />
                <LsMetric value={formatTime(elapsed)} label="" sublabel={t('driveTime')} color={undefined} />
                <LsMetric value={drive.distance.toFixed(1)} label="km" sublabel="dist" color={undefined} />
                <LsMetric value={`${drive.score}`} label="" sublabel="score" color={scoreColor} />
              </View>
            )}

            {/* Nav card landscape */}
            {destination && (
              <NavCard
                step={currentStep}
                nextStep={nextStep}
                distText={distToStepTxt}
                eta={eta}
                stepIdx={currentStepIdx}
                totalSteps={navSteps.length}
                isRerouting={isRerouting}
                destName={destination.name}
                onClearDest={clearRoute}
                compact={true}
              />
            )}

            {/* Speed chip landscape */}
            {destination && (
              <View style={styles.lsSpeedChip}>
                <Text style={styles.speedChipNum}>{drive.currentSpeed}</Text>
                <Text style={styles.speedChipUnit}>km/h</Text>
              </View>
            )}

            {/* Search button landscape */}
            {!destination && !showSearch && (
              <TouchableOpacity style={styles.lsSearchBtn} onPress={() => setShowSearch(true)}>
                <Ionicons name="search" size={15} color={Colors.textPrimary} />
                <Text style={styles.searchFloatText}>Search destination...</Text>
              </TouchableOpacity>
            )}

            <View style={{ flex: 1 }} />

            <View style={styles.lsButtons}>
              {contacts.length > 0 && (
                <TouchableOpacity style={[styles.emergencyBtn, { paddingVertical: 10 }]} onPress={() => setShowEmergency(true)}>
                  <Ionicons name="call" size={17} color="#fff" />
                  <Text style={[styles.btnText, { fontSize: 13 }]}>{t('callEmergency')}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.endBtn, { paddingVertical: 10 }]} onPress={handleEndDrive}>
                <Ionicons name="stop-circle" size={19} color="#fff" />
                <Text style={[styles.btnText, { fontSize: 13 }]}>{t('endDrive')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </SafeAreaView>
      )}

      {/* ── Search panel ── */}
      {showSearch && (
        <View style={styles.searchPanel}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={18} color={Colors.textMuted} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search destination..."
              placeholderTextColor={Colors.textMuted}
              value={searchQuery}
              onChangeText={handleSearchChange}
              autoFocus
            />
            {searchLoading && <ActivityIndicator size="small" color={Colors.primary} />}
            <TouchableOpacity onPress={() => { setShowSearch(false); setSuggestions([]); }}>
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
          {!searchLoading && searchQuery.length >= 3 && suggestions.length === 0 && (
            <Text style={styles.noResults}>No results found</Text>
          )}
        </View>
      )}

      {/* ── Alert overlay ── */}
      {alertOverlay.visible && (
        <TouchableWithoutFeedback onPress={dismissAlert}>
          <View style={[
            styles.alertOverlay,
            alertOverlay.type === 'speeding' ? styles.alertRed : styles.alertOrange,
          ]}>
            <View style={styles.alertContent}>
              <Text style={styles.alertIcon}>{alertOverlay.type === 'speeding' ? '🚨' : '⚠️'}</Text>
              <Text style={styles.alertTitle}>
                {alertOverlay.type === 'speeding' ? 'OVERSPEED!' : 'AGGRESSIVE DRIVING!'}
              </Text>
              <Text style={styles.alertMsg}>{alertOverlay.message}</Text>
              <Text style={styles.alertDismiss}>Tap anywhere to dismiss</Text>
            </View>
          </View>
        </TouchableWithoutFeedback>
      )}

      {/* ── Emergency modal ── */}
      <Modal visible={showEmergency} transparent animationType="slide">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowEmergency(false)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('emergencyTitle')}</Text>
            {contacts.map((c) => (
              <TouchableOpacity key={c.id} style={styles.contactRow} onPress={() => callContact(c.phone)}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{c.name[0].toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.contactName}>{c.name}</Text>
                  <Text style={styles.contactPhone}>{c.phone}</Text>
                </View>
                <View style={styles.callBtn}>
                  <Ionicons name="call" size={20} color="#fff" />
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

function MetricBlock({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={styles.metricBlock}>
      <Text style={[styles.bigNumber, color ? { color } : {}]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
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

// ✅ NavCard — Google Maps green style
function NavCard({
  step, nextStep, distText, eta, stepIdx, totalSteps,
  isRerouting, destName, onClearDest, compact,
}: {
  step: NavStep | undefined;
  nextStep: NavStep | undefined;
  distText: string;
  eta: string | null;
  stepIdx: number;
  totalSteps: number;
  isRerouting: boolean;
  destName: string;
  onClearDest: () => void;
  compact: boolean;
}) {
  const iconSize    = compact ? 30 : 48;
  const arrowBoxSize = compact ? 50 : 66;
  const iconInfo    = step ? maneuverIconInfo(step.maneuver) : { name: 'arrow-up', rotate: 0 };

  return (
    <View style={[styles.navCard, compact && styles.navCardCompact]}>

      {/* Rerouting banner */}
      {isRerouting && (
        <View style={styles.rerouteBanner}>
          <ActivityIndicator size="small" color="#fff" />
          <Text style={styles.rerouteText}>Rerouting…</Text>
        </View>
      )}

      {/* ✅ Main row: arrow box + distance + instruction */}
      {step ? (
        <View style={[styles.navMain, compact && { paddingVertical: 10, paddingHorizontal: 10 }]}>
          {/* Arrow box — white bg circle like Google Maps */}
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

          {/* Distance + instruction */}
          <View style={styles.navTextBox}>
            <Text style={[styles.navDist, compact && { fontSize: 26 }]} numberOfLines={1}>
              {distText}
            </Text>
            <Text style={[styles.navInstr, compact && { fontSize: 13 }]} numberOfLines={2}>
              {step.instruction}
            </Text>
          </View>
        </View>
      ) : (
        <View style={[styles.navMain, compact && { paddingVertical: 10 }]}>
          <View style={[styles.navArrowBox, { width: arrowBoxSize, height: arrowBoxSize }]}>
            <Ionicons name="checkmark-circle" size={iconSize} color={NAV_GREEN} />
          </View>
          <View style={styles.navTextBox}>
            <Text style={[styles.navDist, compact && { fontSize: 22 }]}>Arrived</Text>
          </View>
        </View>
      )}

      {/* "Then" next-step strip */}
      {nextStep && (
        <View style={styles.navNext}>
          <Text style={styles.navNextLabel}>Then  </Text>
          <Ionicons
            // @ts-ignore
            name={maneuverIconInfo(nextStep.maneuver).name}
            size={13}
            color="rgba(255,255,255,0.75)"
          />
          <Text style={styles.navNextText} numberOfLines={1}>  {nextStep.instruction}</Text>
        </View>
      )}

      {/* ETA row */}
      {eta && (
        <View style={styles.navEtaRow}>
          <Ionicons name="time-outline" size={13} color="rgba(255,255,255,0.85)" />
          <Text style={styles.navEtaText}>{eta} remaining</Text>
          <Text style={styles.navStepCount}>{stepIdx + 1}/{totalSteps}</Text>
        </View>
      )}

      {/* Destination row */}
      <View style={styles.navDestRow}>
        <Ionicons name="location" size={14} color="#EA4335" />
        <Text style={styles.navDestText} numberOfLines={1}>{destName}</Text>
        <TouchableOpacity onPress={onClearDest} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.6)" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },

  // Portrait top bar
  topBar:  { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
  topCard: {
    flexDirection: 'row', margin: 8,
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.lg,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border, ...Shadow.card,
  },
  metricBlock: { flex: 1, alignItems: 'center' },
  div:         { width: 1, backgroundColor: Colors.border, marginVertical: 4 },
  bigNumber:   { fontSize: Typography.xl, fontWeight: '800', color: Colors.textPrimary },
  metricLabel: { fontSize: 10, color: Colors.textMuted, marginTop: 2, fontWeight: '500' },

  // ✅ Nav card — Google Maps green
  navCard: {
    margin: 8,
    backgroundColor: NAV_GREEN,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    ...Shadow.card,
  },
  navCardCompact: { margin: 0, borderRadius: Radius.md },

  rerouteBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)', paddingVertical: 5, gap: 8,
  },
  rerouteText: { color: '#fff', fontSize: 13, fontWeight: '600' },

  navMain: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 14, gap: 12,
    backgroundColor: NAV_GREEN,
  },
  // ✅ White arrow box (Google Maps style)
  navArrowBox: {
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    // subtle shadow to lift it off the green bg
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  navTextBox: { flex: 1 },
  navDist:    {
    fontSize: 34, fontWeight: '900', color: '#fff', lineHeight: 38,
  },
  navInstr: {
    fontSize: 15, fontWeight: '600', color: 'rgba(255,255,255,0.93)',
    marginTop: 3, lineHeight: 20,
  },

  navNext: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: NAV_GREEN_DARK,
    paddingHorizontal: 14, paddingVertical: 7,
  },
  navNextLabel: { color: 'rgba(255,255,255,0.70)', fontSize: 12, fontWeight: '700' },
  navNextText:  { flex: 1, color: 'rgba(255,255,255,0.70)', fontSize: 12 },

  navEtaRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: NAV_GREEN_DARK,
    paddingHorizontal: 14, paddingVertical: 6,
  },
  navEtaText:   { flex: 1, color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '600' },
  navStepCount: { color: 'rgba(255,255,255,0.55)', fontSize: 11 },

  navDestRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingHorizontal: 14, paddingVertical: 8,
  },
  navDestText: { flex: 1, color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '500' },

  // ✅ Speed chip — white card like Google Maps
  speedChip: {
    position: 'absolute', zIndex: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.md,
    paddingHorizontal: 10, paddingVertical: 6,
    alignItems: 'center',
    minWidth: 58,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  speedChipNum:  { fontSize: 22, fontWeight: '900', color: '#202124' },
  speedChipUnit: { fontSize: 10, color: '#5F6368', fontWeight: '600' },

  // ✅ Recenter button — white circle, blue icon (exact Google Maps style)
  relockBtn: {
    position: 'absolute', zIndex: 30,
    backgroundColor: '#FFFFFF',
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 }, elevation: 6,
  },

  // Search float button
  searchFloatBtn: {
    position: 'absolute', left: 16, right: 16,
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border, zIndex: 10,
  },
  searchFloatText: { color: Colors.textMuted, fontSize: Typography.md, flex: 1 },

  // Bottom bar
  bottomBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    padding: 16, gap: 8, zIndex: 10,
  },
  emergencyBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.danger, borderRadius: Radius.md,
    paddingVertical: 14, gap: 8,
  },
  endBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.md,
    paddingVertical: 14, gap: 8,
    borderWidth: 1, borderColor: Colors.border,
  },
  btnText: { color: '#fff', fontWeight: '700', fontSize: Typography.md },

  // Landscape sidebar
  lsWrapper: { position: 'absolute', top: 0, left: 0, bottom: 0, zIndex: 20 },
  lsSidebar: {
    width: 280,
    backgroundColor: 'rgba(15,15,15,0.93)',
    paddingHorizontal: 8, paddingVertical: 8,
    borderRightWidth: 1, borderRightColor: Colors.border,
    flex: 1, gap: 6,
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
    backgroundColor: '#FFFFFF', borderRadius: Radius.md,
    paddingHorizontal: 10, paddingVertical: 6,
    alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  lsSearchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.mapOverlay, borderRadius: Radius.md,
    padding: 10, borderWidth: 1, borderColor: Colors.border,
  },
  lsButtons: { gap: 6 },

  // Search panel
  searchPanel: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: Colors.background, zIndex: 50, paddingTop: 60,
  },
  searchRow: {
    flexDirection: 'row', alignItems: 'center',
    margin: 12, backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.md, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
  },
  searchInput:    { flex: 1, color: Colors.textPrimary, fontSize: Typography.md },
  suggestionList: { marginHorizontal: 12 },
  suggestionItem: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  suggestionText: { flex: 1, color: Colors.textPrimary, fontSize: Typography.sm },
  noResults: {
    textAlign: 'center', color: Colors.textMuted,
    fontSize: Typography.sm, marginTop: 32,
  },

  // Alert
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

  // Modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Colors.surfaceElevated,
    borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    padding: Spacing.xl, paddingBottom: 48,
  },
  modalTitle: {
    fontSize: Typography.xl, fontWeight: '800',
    color: Colors.textPrimary, marginBottom: Spacing.lg,
  },
  contactRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.dangerLight, alignItems: 'center', justifyContent: 'center',
  },
  avatarText:   { color: Colors.danger, fontWeight: '700', fontSize: Typography.lg },
  contactName:  { fontSize: Typography.md, fontWeight: '600', color: Colors.textPrimary },
  contactPhone: { fontSize: Typography.sm, color: Colors.textSecondary },
  callBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.danger, alignItems: 'center', justifyContent: 'center',
  },
});

const darkMapStyle = [
  { elementType: 'geometry',            stylers: [{ color: '#212121' }] },
  { elementType: 'labels.icon',         stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill',    stylers: [{ color: '#757575' }] },
  { elementType: 'labels.text.stroke',  stylers: [{ color: '#212121' }] },
  { featureType: 'road',                elementType: 'geometry', stylers: [{ color: '#2c2c2c' }] },
  { featureType: 'road.arterial',       elementType: 'geometry', stylers: [{ color: '#373737' }] },
  { featureType: 'road.highway',        elementType: 'geometry', stylers: [{ color: '#3c3c3c' }] },
  { featureType: 'water',               elementType: 'geometry', stylers: [{ color: '#000000' }] },
  { featureType: 'poi',                 stylers: [{ visibility: 'off' }] },
];