import selectSound from '../../audio/select.mp3';
import matchSound from '../../audio/match.mp3';
import invalidSound from '../../audio/invalid.mp3';
import levelCompleteSound from '../../audio/level_complete.mp3';
import levelFailedSound from '../../audio/level_failed.mp3';

import { readSoundEnabled } from './preferences';

export type GameSound = 'select' | 'match' | 'invalid' | 'levelComplete' | 'levelFailed';

const SOUND_SOURCES: Record<GameSound, string> = {
  select: selectSound,
  match: matchSound,
  invalid: invalidSound,
  levelComplete: levelCompleteSound,
  levelFailed: levelFailedSound,
};

const ignoreAudioPlayFailure = () => undefined;

export function playGameSound(sound: GameSound) {
  if (!readSoundEnabled()) return;

  const audio = new Audio(SOUND_SOURCES[sound]);
  audio.preload = 'auto';

  void audio.play().catch(ignoreAudioPlayFailure);
}
