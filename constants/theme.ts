//contants/theme.ts

export const DarkColors = {
  primary: '#00E676',
  primaryDark: '#00C853',
  primaryLight: '#69F0AE',
  background: '#0A0A0A',
  surface: '#141414',
  surfaceElevated: '#1E1E1E',
  border: '#2A2A2A',
  textPrimary: '#FFFFFF',
  textSecondary: '#D1D5DB',
  textMuted: '#9CA3AF',
  textOnPrimary: '#0A0A0A',
  danger: '#FF4444',
  dangerLight: '#FF444422',
  warning: '#FFA726',
  warningLight: '#FFA72622',
  success: '#00E676',
  info: '#29B6F6',
  mapOverlay: 'rgba(10,10,10,0.85)',
  transparent: 'transparent',
};

export const LightColors = {
  primary: '#00C853',
  primaryDark: '#009624',
  primaryLight: '#5EFC82',
  background: '#F5F5F5',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  border: '#E0E0E0',
  textPrimary: '#0A0A0A',
  textSecondary: '#555555',
  textMuted: '#909090',
  textOnPrimary: '#FFFFFF',
  danger: '#D32F2F',
  dangerLight: '#D32F2F22',
  warning: '#F57C00',
  warningLight: '#F57C0022',
  success: '#2E7D32',
  info: '#0288D1',
  mapOverlay: 'rgba(255,255,255,0.85)',
  transparent: 'transparent',
};

// Keeps all existing screens working without changes
export const Colors = DarkColors;

export const Typography = {
  xs: 11, sm: 13, md: 15, lg: 17,
  xl: 20, xxl: 24, xxxl: 32, display: 48,
};

export const Spacing = {
  xs: 4, sm: 8, md: 12, lg: 16,
  xl: 24, xxl: 32, xxxl: 48,
};

export const Radius = {
  sm: 8, md: 12, lg: 16, xl: 24, full: 9999,
};

export const Shadow = {
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  green: {
    shadowColor: '#00E676',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 10,
  },
};
