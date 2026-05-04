import { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { Accelerometer } from 'expo-sensors';
import { useStore } from './useStore';

const SPEED_LIMIT_KMH = 80;
const AGGRESSIVE_G_THRESHOLD = 0.8;

export function useGPS() {
  const { drive, updateDrive, addSpeedingEvent, addAggressiveEvent } = useStore();
  const [hasPermission, setHasPermission] = useState(false);
  const locationSub = useRef<Location.LocationSubscription | null>(null);
  const accelSub = useRef<ReturnType<typeof Accelerometer.addListener> | null>(null);
  const lastLocation = useRef<Location.LocationObject | null>(null);

  const requestPermissions = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return false;
    setHasPermission(true);
    return true;
  };

  useEffect(() => {
    if (!drive.isActive) { stopTracking(); return; }
    startTracking();
    return () => stopTracking();
  }, [drive.isActive]);

  const startTracking = async () => {
    const ok = await requestPermissions();
    if (!ok) return;

    locationSub.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 5 },
      (location) => {
        const speedKmh = Math.max(0, (location.coords.speed ?? 0) * 3.6);
        let addedDistance = 0;
        if (lastLocation.current) {
          addedDistance = getDistanceKm(
            lastLocation.current.coords.latitude, lastLocation.current.coords.longitude,
            location.coords.latitude, location.coords.longitude
          );
        }
        lastLocation.current = location;
        updateDrive({
          currentSpeed: Math.round(speedKmh),
          maxSpeed: Math.max(drive.maxSpeed, speedKmh),
          distance: drive.distance + addedDistance,
          route: [...drive.route, { latitude: location.coords.latitude, longitude: location.coords.longitude }],
        });
        if (speedKmh > SPEED_LIMIT_KMH) addSpeedingEvent();
      }
    );

    Accelerometer.setUpdateInterval(500);
    accelSub.current = Accelerometer.addListener(({ x, y, z }) => {
      const netG = Math.abs(Math.sqrt(x * x + y * y + z * z) - 1.0);
      if (netG > AGGRESSIVE_G_THRESHOLD) addAggressiveEvent();
    });
  };

  const stopTracking = () => {
    locationSub.current?.remove();
    accelSub.current?.remove();
    locationSub.current = null;
    accelSub.current = null;
  };

  return { hasPermission, requestPermissions };
}

function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
