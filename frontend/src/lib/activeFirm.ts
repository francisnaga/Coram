const ACTIVE_FIRM_KEY = 'coram.activeFirmId';
const LEGACY_ACTIVE_FIRM_KEY = 'chambers.activeFirmId';

export const getActiveFirmId = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const current = window.localStorage.getItem(ACTIVE_FIRM_KEY);
    if (current) return current;

    const legacy = window.localStorage.getItem(LEGACY_ACTIVE_FIRM_KEY);
    if (legacy) {
      window.localStorage.setItem(ACTIVE_FIRM_KEY, legacy);
      window.localStorage.removeItem(LEGACY_ACTIVE_FIRM_KEY);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
};

export const setActiveFirmId = (firmId: string): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_FIRM_KEY, firmId);
    window.localStorage.removeItem(LEGACY_ACTIVE_FIRM_KEY);
  } catch {
    // Ignore storage failures
  }
};

export const clearActiveFirmId = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACTIVE_FIRM_KEY);
    window.localStorage.removeItem(LEGACY_ACTIVE_FIRM_KEY);
  } catch {
    // Ignore storage failures
  }
};
