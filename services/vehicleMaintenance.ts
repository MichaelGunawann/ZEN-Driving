import { Vehicle } from '../hooks/useStore';

export type MaintenanceKey = 'service' | 'oil' | 'tire';

export const MAINTENANCE_INTERVALS_KM: Record<MaintenanceKey, number> = {
  service: 10000,
  oil: 5000,
  tire: 500,
};

export const MAINTENANCE_REMINDER_KM = 50;

export function maintenanceUsedKm(vehicle: Vehicle, key: MaintenanceKey) {
  if (key === 'service') return Math.max(0, vehicle.distanceSinceServiceKm ?? 0);
  if (key === 'oil') return Math.max(0, vehicle.distanceSinceOilKm ?? 0);
  return Math.max(0, vehicle.distanceSinceTireCheckKm ?? 0);
}

export function getVehicleMaintenanceItems(vehicle?: Vehicle | null) {
  if (!vehicle) return [];
  return (Object.keys(MAINTENANCE_INTERVALS_KM) as MaintenanceKey[]).map((key) => {
    const intervalKm = MAINTENANCE_INTERVALS_KM[key];
    const usedKm = maintenanceUsedKm(vehicle, key);
    const remainingKm = Math.round(intervalKm - usedKm);
    return {
      key,
      intervalKm,
      usedKm: Math.round(usedKm),
      remainingKm,
      isNear: remainingKm > 0 && remainingKm <= MAINTENANCE_REMINDER_KM,
      isOverdue: remainingKm <= 0,
    };
  });
}

export function getDueMaintenanceItems(vehicle?: Vehicle | null) {
  return getVehicleMaintenanceItems(vehicle).filter((item) => item.isOverdue);
}

export function getNearMaintenanceItems(vehicle?: Vehicle | null) {
  return getVehicleMaintenanceItems(vehicle).filter((item) => item.isNear || item.isOverdue);
}

export function applyDistanceToPrimaryVehicle(vehicles: Vehicle[] = [], distanceKm: number) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || vehicles.length === 0) return vehicles;
  const primary = vehicles.find((vehicle) => vehicle.isPrimary) ?? vehicles[0];
  return vehicles.map((vehicle) => {
    if (vehicle.id !== primary.id) return vehicle;
    return {
      ...vehicle,
      distanceSinceServiceKm: Math.max(0, (vehicle.distanceSinceServiceKm ?? 0) + distanceKm),
      distanceSinceOilKm: Math.max(0, (vehicle.distanceSinceOilKm ?? 0) + distanceKm),
      distanceSinceTireCheckKm: Math.max(0, (vehicle.distanceSinceTireCheckKm ?? 0) + distanceKm),
    };
  });
}

export function maintenanceLabelKey(key: MaintenanceKey) {
  if (key === 'service') return 'lastService';
  if (key === 'oil') return 'lastOilChange';
  return 'lastTirePressureCheck';
}
