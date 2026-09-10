import { create } from 'zustand';

export interface Vehicle {
  id: string;
  brand: string; // merk
  model?: string;
  category?: 'SUV' | 'Sedan' | 'Hatchback' | 'MPV' | 'Pickup' | 'Van' | 'Other';
  year: number;  // tahun registrasi
  isPrimary?: boolean;
  plateNumber?: string;
  lastServiceAt?: string;
  lastOilChangeAt?: string;
  lastTirePressureCheckAt?: string;
  lastVehicleCheckAt?: string;
  lastVehicleCheckScore?: number;
  distanceSinceServiceKm?: number;
  distanceSinceOilKm?: number;
  distanceSinceTireCheckKm?: number;
  lastMaintenanceReminderAt?: string;
  currentTirePsi?: number;
  recommendedTirePsi?: number;
}

export interface DriverProfile {
  ageRange: '17-25' | '26-35' | '36-45' | '45-60' | '';
  gender: 'Pria' | 'Wanita' | '';
  drivingExperience: '<1' | '1-3' | '3-5' | '>5' | '';
  tollFrequency: 'jarang' | 'sering' | 'setiap-hari' | '';
  speedingFrequency: 'tidak-pernah' | 'jarang' | 'cukup-sering' | 'sering' | 'sangat-sering' | '';
  phoneWhileDriving: 'tidak-pernah' | 'jarang' | 'cukup-sering' | 'sering' | 'selalu' | '';
  hadTollAccident: boolean | null;
}

export interface PreDriveCheck {
  kssScore: number | null;
  isTired: boolean | null;
  isEmotional: boolean | null;
  noPhone: boolean | null;
  checkedAt: number;
}

export interface UserProfile {
  uid: string;
  name: string;
  driverID: string;
  email: string;
  photoURL?: string;
  vehicles: Vehicle[];
  emergencyContacts?: EmergencyContact[];
  driverProfile?: DriverProfile;
  totalScore: number;
  totalTrips: number;
  friends?: string[];
  incomingFriendRequests?: string[];
  outgoingFriendRequests?: string[];
  friendRequestProfiles?: Record<string, {
    uid: string;
    name: string;
    driverID: string;
    photoURL?: string | null;
  }>;
  friendRequestDecisions?: Record<string, string>;
  hideGlobalProfile?: boolean;
  hideFriendProfile?: boolean;
  totalDistanceKm?: number;
  totalSpeedingEvents?: number;
  totalAggressiveEvents?: number;
  recentDriveHistory?: {
    id: string;
    date: string;
    score: number;
    distance: number;
    speedingEvents: number;
    aggressiveEvents: number;
  }[];
  lastVehicleCheck?: string; // ISO date string
  vehicleCheckStreak?: number;
  dndEnabled?: boolean; // DND setting
  locationSharingEnabled?: boolean;
  liveLocation?: {
    latitude: number;
    longitude: number;
    heading?: number | null;
    speed?: number | null;
    updatedAt?: number;
  } | null;
  publicAchievementBadges?: string[];
  demoDataEnabled?: boolean;
  demoDataVersion?: string;
  demoLeaderboardEntries?: any[];
  demoCrashStats?: {
    crashes: number;
    deaths: number;
    injuries: number;
  };
  demoCrashNews?: any[];
}

export interface DriveSession {
  isActive: boolean;
  startTime: number | null;
  distance: number;
  currentSpeed: number;
  maxSpeed: number;
  speedingEvents: number;
  aggressiveEvents: number;
  score: number;
  route: { latitude: number; longitude: number }[];
  preDriveCheck: PreDriveCheck | null;
}

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relation?: string;
  isPriority?: boolean;
  isSystem?: boolean;
  channel?: 'whatsapp' | 'phone';
}

interface Store {
  user: UserProfile | null;
  drive: DriveSession;
  emergencyContacts: EmergencyContact[];

  setUser: (user: UserProfile | null) => void;
  updateUser: (data: Partial<UserProfile>) => void;
  updateDrive: (data: Partial<DriveSession>) => void;
  resetDrive: () => void;
  setEmergencyContacts: (contacts: EmergencyContact[]) => void;
  addEmergencyContact: (contact: EmergencyContact) => void;
  removeEmergencyContact: (contactId: string) => void;

  // Vehicle management
// Language
  language: string;
  setLanguage: (lang: string) => void;

  // Vehicle management
  addVehicle: (vehicle: Vehicle) => void;  removeVehicle: (vehicleId: string) => void;
  setPrimaryVehicle: (vehicleId: string) => void;
}

/**
 * Normalize a raw Firestore profile so fields missing in older documents
 * (created before vehicles/driverProfile existed) always have safe defaults.
 * Call this whenever loading a user from Firestore or setting user in store.
 */
export function normalizeUser(raw: any): UserProfile {
  return {
    uid:               raw.uid        ?? '',
    name:              raw.name       ?? '',
    driverID:          raw.driverID   ?? '',
    email:             raw.email      ?? '',
    photoURL:          raw.photoURL   ?? undefined,
    vehicles:          Array.isArray(raw.vehicles) ? raw.vehicles : [],
    emergencyContacts: Array.isArray(raw.emergencyContacts) ? raw.emergencyContacts : [],
    driverProfile:     raw.driverProfile ?? undefined,
    totalScore:        raw.totalScore    ?? 0,
    totalTrips:        raw.totalTrips    ?? 0,
    friends:           raw.friends       ?? [],
    incomingFriendRequests: Array.isArray(raw.incomingFriendRequests) ? raw.incomingFriendRequests : [],
    outgoingFriendRequests: Array.isArray(raw.outgoingFriendRequests) ? raw.outgoingFriendRequests : [],
    friendRequestProfiles: raw.friendRequestProfiles && typeof raw.friendRequestProfiles === 'object' ? raw.friendRequestProfiles : {},
    friendRequestDecisions: raw.friendRequestDecisions && typeof raw.friendRequestDecisions === 'object' ? raw.friendRequestDecisions : {},
    hideGlobalProfile: raw.hideGlobalProfile ?? false,
    hideFriendProfile: raw.hideFriendProfile ?? false,
    totalDistanceKm:    raw.totalDistanceKm ?? 0,
    totalSpeedingEvents: raw.totalSpeedingEvents ?? 0,
    totalAggressiveEvents: raw.totalAggressiveEvents ?? 0,
    recentDriveHistory: Array.isArray(raw.recentDriveHistory) ? raw.recentDriveHistory : [],
    lastVehicleCheck:  raw.lastVehicleCheck  ?? undefined,
    vehicleCheckStreak: raw.vehicleCheckStreak ?? 0,
    dndEnabled:        raw.dndEnabled ?? false,
    locationSharingEnabled: raw.locationSharingEnabled ?? false,
    liveLocation:      raw.liveLocation ?? null,
    publicAchievementBadges: Array.isArray(raw.publicAchievementBadges) ? raw.publicAchievementBadges.slice(0, 3) : [],
    demoDataEnabled:   raw.demoDataEnabled ?? false,
    demoDataVersion:   raw.demoDataVersion ?? undefined,
    demoLeaderboardEntries: Array.isArray(raw.demoLeaderboardEntries) ? raw.demoLeaderboardEntries : [],
    demoCrashStats:    raw.demoCrashStats ?? undefined,
    demoCrashNews:     Array.isArray(raw.demoCrashNews) ? raw.demoCrashNews : [],
  };
}

const initialDrive: DriveSession = {
  isActive: false,
  startTime: null,
  distance: 0,
  currentSpeed: 0,
  maxSpeed: 0,
  speedingEvents: 0,
  aggressiveEvents: 0,
  score: 0,
  route: [],
  preDriveCheck: null,
};

export const useStore = create<Store>((set) => ({
  user: null,
  drive: initialDrive,
  emergencyContacts: [],
  language: 'en',

  setUser: (user) => {
    const normalized = user ? normalizeUser(user) : null;
    set({
      user: normalized,
      emergencyContacts: normalized?.emergencyContacts ?? [],
    });
  },

  updateUser: (data) =>
    set((state) => {
      const normalized = state.user ? normalizeUser({ ...state.user, ...data }) : null;
      return {
        user: normalized,
        emergencyContacts: data.emergencyContacts ?? state.emergencyContacts,
      };
    }),

  updateDrive: (data) =>
    set((state) => ({
      drive: {
        ...state.drive,
        ...data,
        route: data.route
          ? [...state.drive.route, ...data.route]
          : state.drive.route,
      },
    })),

  resetDrive: () => set({ drive: initialDrive }),

  setEmergencyContacts: (contacts) => set((state) => ({
    emergencyContacts: contacts,
    user: state.user ? normalizeUser({ ...state.user, emergencyContacts: contacts }) : null,
  })),
  addEmergencyContact: (contact) =>
    set((state) => {
      const emergencyContacts = [...state.emergencyContacts, contact];
      return {
        emergencyContacts,
        user: state.user ? normalizeUser({ ...state.user, emergencyContacts }) : null,
      };
    }),
  removeEmergencyContact: (contactId) =>
    set((state) => {
      const emergencyContacts = state.emergencyContacts.filter((contact) => contact.id !== contactId);
      return {
        emergencyContacts,
        user: state.user ? normalizeUser({ ...state.user, emergencyContacts }) : null,
      };
    }),
  setLanguage: (lang) => set({ language: lang }),
  addVehicle: (vehicle) =>
    set((state) => {
      if (!state.user) return state;
      const vehicles = [...(state.user.vehicles ?? [])];
      if (vehicles.length === 0) vehicle.isPrimary = true;
      return { user: normalizeUser({ ...state.user, vehicles: [...vehicles, vehicle] }) };
    }),

  removeVehicle: (vehicleId) =>
    set((state) => {
      if (!state.user) return state;
      const vehicles = (state.user.vehicles ?? []).filter((v) => v.id !== vehicleId);
      if (vehicles.length > 0 && !vehicles.find((v) => v.isPrimary)) {
        vehicles[0].isPrimary = true;
      }
      return { user: normalizeUser({ ...state.user, vehicles }) };
    }),

  setPrimaryVehicle: (vehicleId) =>
    set((state) => {
      if (!state.user) return state;
      const vehicles = (state.user.vehicles ?? []).map((v) => ({
        ...v,
        isPrimary: v.id === vehicleId,
      }));
      return { user: normalizeUser({ ...state.user, vehicles }) };
    }),
}));
