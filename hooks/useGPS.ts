import { useEffect, useRef } from 'react';
import * as Location from 'expo-location';
import { useStore } from './useStore';
import { createSafetyDetector } from '../services/safetyDetection';

const GPS_STARTUP_FILTER_MS = 20000;
const GPS_GOOD_ACCURACY_M = 35;
const GPS_MAX_ACCEPTED_ACCURACY_M = 80;

export function useGPS() {
  const updateDrive = useStore((s) => s.updateDrive);
  const isActive = useStore((s) => s.drive.isActive);
  const getState = useStore.getState;

  const locationSub = useRef<Location.LocationSubscription | null>(null);
  const lastLocation = useRef<Location.LocationObject | null>(null);
  const maxSpeedRef = useRef(0);
  const distanceRef = useRef(0);
  const safetyDetectorRef = useRef(createSafetyDetector());
  const trackingStartedAtRef = useRef(0);

  useEffect(() => {
    if (!isActive) {
      stopTracking();
      return;
    }

    startTracking();
    return () => stopTracking();
  }, [isActive]);

  const startTracking = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return;

    maxSpeedRef.current = 0;
    distanceRef.current = 0;
    lastLocation.current = null;
    safetyDetectorRef.current.reset();
    trackingStartedAtRef.current = Date.now();

    locationSub.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 500,
        distanceInterval: 0,
      },
      (location) => {
        const now = Date.now();
        const accuracy = location.coords.accuracy ?? GPS_MAX_ACCEPTED_ACCURACY_M;
        const isStartup = now - trackingStartedAtRef.current < GPS_STARTUP_FILTER_MS;
        if (accuracy > (isStartup ? GPS_GOOD_ACCURACY_M : GPS_MAX_ACCEPTED_ACCURACY_M)) return;

        const speedKmh = Math.max(0, (location.coords.speed ?? 0) * 3.6);
        const coords = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        };

        let addedDistance = 0;
        if (lastLocation.current) {
          addedDistance = getDistanceKm(
            lastLocation.current.coords.latitude,
            lastLocation.current.coords.longitude,
            coords.latitude,
            coords.longitude,
          );
        }
        if (lastLocation.current && addedDistance > 0.12 && speedKmh < 10) return;
        lastLocation.current = location;

        if (speedKmh > maxSpeedRef.current) maxSpeedRef.current = speedKmh;
        distanceRef.current += addedDistance;

        updateDrive({
          currentSpeed: Math.round(speedKmh),
          maxSpeed: maxSpeedRef.current,
          distance: distanceRef.current,
          route: [coords],
        });

        const safety = safetyDetectorRef.current.update(speedKmh, now);
        for (const event of safety.events) {
          const currentDrive = getState().drive;
          const hadViolation = currentDrive.speedingEvents + currentDrive.aggressiveEvents > 0;
          if (event === 'overspeeding') {
            updateDrive({
              speedingEvents: currentDrive.speedingEvents + 1,
              score: hadViolation ? currentDrive.score - 8 : 0,
            });
          } else {
            updateDrive({
              aggressiveEvents: currentDrive.aggressiveEvents + 1,
              score: hadViolation ? currentDrive.score - 12 : 0,
            });
          }
        }
      },
    );
  };

  const stopTracking = () => {
    locationSub.current?.remove();
    locationSub.current = null;
  };

  return {
    requestPermissions: async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      return status === 'granted';
    },
  };
}

function getDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) *
    Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
