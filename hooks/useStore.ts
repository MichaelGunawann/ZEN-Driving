import { create } from 'zustand';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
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
  route: Array<{ latitude: number; longitude: number }>;
}


interface AppState {
  user: UserProfile | null;
  setUser: (user: UserProfile | null) => void;
  language: 'en' | 'id';
  setLanguage: (lang: 'en' | 'id') => void;
  drive: DriveSession;
  startDrive: () => void;
  endDrive: () => DriveSession;
  updateDrive: (data: Partial<DriveSession>) => void;
  addSpeedingEvent: () => void;
  addAggressiveEvent: () => void;
  emergencyContacts: EmergencyContact[];
  addEmergencyContact: (contact: EmergencyContact) => void;
  removeEmergencyContact: (id: string) => void;
}

const defaultDrive: DriveSession = {
  isActive: false, startTime: null, distance: 0,
  currentSpeed: 0, maxSpeed: 0, speedingEvents: 0,
  aggressiveEvents: 0, score: 100, route: [],
};

export const useStore = create<AppState>((set, get) => ({
  user: null,
  setUser: (user) => set({ user }),
  language: 'en',
  setLanguage: (language) => set({ language }),
  drive: { ...defaultDrive },
  startDrive: () => set({ drive: { ...defaultDrive, isActive: true, startTime: Date.now() } }),
  endDrive: () => {
    const session = get().drive;
    set({ drive: { ...defaultDrive } });
    return session;
  },
  updateDrive: (data) => set((state) => ({ drive: { ...state.drive, ...data } })),
  addSpeedingEvent: () => set((state) => ({
    drive: { ...state.drive, speedingEvents: state.drive.speedingEvents + 1, score: Math.max(0, state.drive.score - 5) },
  })),
  addAggressiveEvent: () => set((state) => ({
    drive: { ...state.drive, aggressiveEvents: state.drive.aggressiveEvents + 1, score: Math.max(0, state.drive.score - 3) },
  })),
  emergencyContacts: [],
  addEmergencyContact: (contact) => set((state) => ({ emergencyContacts: [...state.emergencyContacts, contact] })),
  removeEmergencyContact: (id) => set((state) => ({ emergencyContacts: state.emergencyContacts.filter((c) => c.id !== id) })),
}));
 
// In hooks/useStore.ts, update UserProfile interface
export interface UserProfile {
  uid: string;
  name: string;
  driverID: string;
  email: string;
  photoURL: string | null;
  vehicle: string;
  totalScore: number;
  totalTrips: number;
  friends?: string[];   // ← add this line
}