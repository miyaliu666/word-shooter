export const SOUND_STORAGE_KEY = 'collocation-shooter-sound-enabled';

export function readSoundEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  return localStorage.getItem(SOUND_STORAGE_KEY) !== 'false';
}

export function writeSoundEnabled(value: boolean): void {
  localStorage.setItem(SOUND_STORAGE_KEY, value ? 'true' : 'false');
}
