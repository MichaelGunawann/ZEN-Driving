import { useCallback, useRef, useState } from 'react';
import { AlertType } from '../components/SafetyAlertModal';
import { createSafetyDetector } from '../services/safetyDetection';

interface AlertState {
  visible: boolean;
  type: AlertType;
  currentSpeed: number;
}

export function useSafetyAlerts() {
  const detectorRef = useRef(createSafetyDetector());
  const [alertState, setAlertState] = useState<AlertState>({
    visible: false,
    type: 'overspeeding',
    currentSpeed: 0,
  });

  const dismissAlert = useCallback(() => {
    setAlertState((prev) => ({ ...prev, visible: false }));
  }, []);

  const checkSpeed = useCallback((currentSpeed: number) => {
    const safety = detectorRef.current.update(currentSpeed);
    const event = safety.events[0];
    if (!event) return;
    setAlertState({
      visible: true,
      type: event,
      currentSpeed: Math.round(currentSpeed),
    });
  }, []);

  const resetAlerts = useCallback(() => {
    detectorRef.current.reset();
    setAlertState({ visible: false, type: 'overspeeding', currentSpeed: 0 });
  }, []);

  return {
    alertState,
    checkSpeed,
    dismissAlert,
    resetAlerts,
  };
}
