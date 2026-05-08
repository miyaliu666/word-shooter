import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTheme } from 'next-themes';
import { CircleHelp, Home, LayoutGrid, Settings } from 'lucide-react';

import { COLLOCATIONS, collocationKey, type Collocation } from '../data/collocations';
import { playGameSound } from '../lib/gameAudio';
import { readSoundEnabled, writeSoundEnabled } from '../lib/preferences';
import { getTranslationsByKeys } from '../lib/translations';
import { HowToPlayRulesList } from '../content/HowToPlayRules';
import LevelProgressGrid from './LevelProgressGrid';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet';
import { Switch } from './ui/switch';

const MAX_LIVES = 5;
/** Max shots per falling target. Once exhausted, the oldest available target becomes active. */
const MAX_AIM_ATTEMPTS_PER_FALLING_WORD = 2;
const LANE_CENTERS = [18, 50, 82];
const BUBBLE_FLIGHT_DURATION_MS = 600;
const MERGE_STAGE_DURATION_MS = 760;
const PHRASE_BUBBLE_DURATION_MS = 2200;
const CLEAR_PAYOFF_HOLD_MS = 1200;

/** Glassy bubble gradient matching fired shots (current target marker). */
const SHOOT_STYLE_BUBBLE_BG =
  'radial-gradient(circle at 28% 26%, color-mix(in srgb, white 92%, transparent) 0%, color-mix(in srgb, white 44%, transparent) 12%, color-mix(in srgb, var(--accent) 24%, transparent) 42%, color-mix(in srgb, var(--primary) 22%, transparent) 74%, color-mix(in srgb, var(--accent) 18%, transparent) 100%)';
const SHOOT_STYLE_BUBBLE_SHADOW =
  'inset 0 0 0 1px color-mix(in srgb, white 22%, transparent), 0 10px 24px color-mix(in srgb, var(--accent) 18%, transparent)';
const LIFELINE_FALLING_BUBBLE_BG =
  'radial-gradient(circle at 28% 26%, color-mix(in srgb, white 88%, transparent) 0%, color-mix(in srgb, rgb(254 243 199) 55%, transparent) 14%, color-mix(in srgb, rgb(251 191 36) 38%, transparent) 44%, color-mix(in srgb, rgb(217 119 6) 42%, transparent) 72%, color-mix(in srgb, rgb(120 53 15) 48%, transparent) 100%)';
const LIFELINE_FALLING_BUBBLE_SHADOW =
  'inset 0 0 0 1px color-mix(in srgb, white 35%, transparent), 0 10px 26px color-mix(in srgb, rgb(245 158 11) 32%, transparent)';

interface FallingWord {
  id: string;
  word: string;
  matchBase: string;
  laneIndex: number;
  laneX: number;
  speed: number;
  spawnedAt: number;
  spawnOrder: number;
  isLifeline?: boolean;
  /** Shots left at this target (each fire costs 1, hit or miss). */
  aimAttemptsLeft: number;
}

interface ResolvingMatch {
  id: string;
  targetId: string;
  baseWord: string;
  word: string;
  phrase: string;
  translation: string;
  x: number;
  y: number;
  phase: 'incoming' | 'merged';
}

export interface LevelConfig {
  levelNumber: number;
  targetCompletedPhrases: number;
  spawnIntervalMs: number;
  fallingSpeedMultiplier: number;
  maxWordsOnScreen: number;
  minWordsOnScreen: number;
  /** Lifeline word: a correct match restores 1 life and does not count toward the phrase goal. */
  lifelineCollocation: Collocation;
}

export interface RoundSummary {
  phrases: Array<{ phrase: string; translation: string; correct: boolean }>;
  outcome: 'cleared' | 'failed';
  completedPhrases: number;
  targetCompletedPhrases: number;
  levelNumber: number;
}

interface GameScreenProps {
  levelConfig: LevelConfig;
  totalLevels: number;
  completedLevels: ReadonlySet<number>;
  onRoundEnd: (summary: RoundSummary) => void;
  onQuitToHome: () => void;
}

function parsePhraseToKey(phrase: string) {
  const [base, ...targetParts] = phrase.trim().split(/\s+/);
  if (!base || targetParts.length === 0) return null;
  return collocationKey(base, targetParts.join(' '));
}

export default function GameScreen({
  levelConfig,
  totalLevels,
  completedLevels,
  onRoundEnd,
  onQuitToHome,
}: GameScreenProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => readSoundEnabled());

  const activeBases = useMemo(() => {
    const lifelineBase = levelConfig.lifelineCollocation.base;
    const bases = Array.from(new Set(COLLOCATIONS.map(collocation => collocation.base)));
    const copy = bases.filter(b => b !== lifelineBase);

    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    return [lifelineBase, ...copy.slice(0, 5)];
  }, [levelConfig.levelNumber, levelConfig.lifelineCollocation.base]);

  const activeCollocations = useMemo(
    () => COLLOCATIONS.filter(c => activeBases.includes(c.base)),
    [activeBases]
  );

  const [selectedBase, setSelectedBase] = useState<string | null>(null);
  const [fallingWords, setFallingWords] = useState<FallingWord[]>([]);
  const [lives, setLives] = useState(MAX_LIVES);
  const [completedPhrases, setCompletedPhrases] = useState(0);
  const [gameActive, setGameActive] = useState(true);
  const [bullets, setBullets] = useState<Array<{
    id: string;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    delay: number;
    size: number;
    opacity: number;
    duration: number;
    sway: number;
    label: string;
  }>>([]);
  const [robotPosition, setRobotPosition] = useState(50);
  const [floatingPhrases, setFloatingPhrases] = useState<
    Array<{ id: string; phrase: string; translation: string; x: number; y: number; isLifeline?: boolean }>
  >([]);
  const [isShooting, setIsShooting] = useState(false);
  const [resolvingMatches, setResolvingMatches] = useState<ResolvingMatch[]>([]);
  const [translationsByKey, setTranslationsByKey] = useState<Record<string, string>>({});
  const handleSelectedFireRef = useRef<() => void>(() => {});
  const recentSpawnLaneIndexesRef = useRef<number[]>([]);
  const roundEndedRef = useRef(false);
  const spawnOrderRef = useRef(0);
  const lifelineSpawnedRef = useRef(false);
  const usedCollocationKeysRef = useRef<Set<string>>(new Set());
  const phrasesUsedRef = useRef<Array<{ phrase: string; translation: string; correct: boolean }>>([]);
  const completedPhrasesRef = useRef(0);
  const livesRef = useRef(MAX_LIVES);
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1024 : window.innerWidth,
    height: typeof window === 'undefined' ? 768 : window.innerHeight,
  }));

  const baseWords = activeBases;
  const isCompactViewport = viewportSize.width < 640;
  const isShortViewport = viewportSize.height < 700;
  const playerBottomOffset = isCompactViewport ? (isShortViewport ? 116 : 128) : 164;
  const playerMouthOffset = isCompactViewport ? 86 : 110;
  const playfieldFloorOffset = isCompactViewport ? 142 : 172;
  const canRunGameplay = gameActive && !helpOpen && !settingsOpen && !progressOpen;
  const maxWordsOnScreen = levelConfig.maxWordsOnScreen;
  const minWordsOnScreen = levelConfig.minWordsOnScreen;
  const spawnIntervalMs = levelConfig.spawnIntervalMs;
  const healthPercent = (lives / MAX_LIVES) * 100;
  const hasIncomingResolution = useMemo(
    () => resolvingMatches.some(match => match.phase === 'incoming'),
    [resolvingMatches]
  );
  const resolvingTargetIds = useMemo(
    () => new Set(resolvingMatches.filter(match => match.phase === 'incoming').map(match => match.targetId)),
    [resolvingMatches]
  );
  const resolveTranslation = useCallback(
    (base: string, target: string) => {
      const key = collocationKey(base, target);
      return translationsByKey[key] ?? '';
    },
    [translationsByKey]
  );

  useEffect(() => {
    let cancelled = false;
    const keys = activeCollocations.map(item => collocationKey(item.base, item.target));

    void getTranslationsByKeys(keys)
      .then(next => {
        if (cancelled) return;
        setTranslationsByKey(next);
      })
      .catch(error => {
        console.warn('Failed to load translations from Supabase RPC get_translations', error);
        if (cancelled) return;
        setTranslationsByKey({});
      });

    return () => {
      cancelled = true;
    };
  }, [activeCollocations]);

  useEffect(() => {
    const updateViewportSize = () => {
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    updateViewportSize();
    window.addEventListener('resize', updateViewportSize);
    window.addEventListener('orientationchange', updateViewportSize);
    return () => {
      window.removeEventListener('resize', updateViewportSize);
      window.removeEventListener('orientationchange', updateViewportSize);
    };
  }, []);

  const finishRound = useCallback(
    (outcome: 'cleared' | 'failed') => {
      if (roundEndedRef.current) {
        return;
      }

      roundEndedRef.current = true;
      setGameActive(false);

      if (outcome === 'failed') {
        playGameSound('levelFailed');
      } else {
        playGameSound('levelComplete');
      }

      window.setTimeout(() => {
        const finalizedPhrases = phrasesUsedRef.current.map(item => {
          if (item.translation) return item;
          const key = parsePhraseToKey(item.phrase);
          if (!key) return item;
          const resolved = translationsByKey[key];
          return resolved ? { ...item, translation: resolved } : item;
        });

        onRoundEnd({
          phrases: finalizedPhrases,
          outcome,
          completedPhrases: completedPhrasesRef.current,
          targetCompletedPhrases: levelConfig.targetCompletedPhrases,
          levelNumber: levelConfig.levelNumber,
        });
      }, 650);
    },
    [levelConfig.levelNumber, levelConfig.targetCompletedPhrases, onRoundEnd, translationsByKey]
  );

  const rememberPhrase = useCallback((phrase: { phrase: string; translation: string; correct: boolean }) => {
    const existingIndex = phrasesUsedRef.current.findIndex(item => item.phrase === phrase.phrase);

    if (existingIndex === -1) {
      phrasesUsedRef.current = [...phrasesUsedRef.current, phrase];
      return;
    }

    const nextPhrases = [...phrasesUsedRef.current];
    nextPhrases[existingIndex] = {
      ...nextPhrases[existingIndex],
      translation: phrase.translation,
      correct: nextPhrases[existingIndex]!.correct || phrase.correct,
    };
    phrasesUsedRef.current = nextPhrases;
  }, []);

  const chooseSpawnLane = useCallback((currentWords: FallingWord[]) => {
    const laneStats = LANE_CENTERS.map((center, index) => ({
      index,
      center,
      count: currentWords.filter(word => Math.abs(word.laneX - center) < 12).length,
    }));
    const lastSpawnLaneIndex = recentSpawnLaneIndexesRef.current.at(-1);
    const lanePool =
      lastSpawnLaneIndex === undefined
        ? laneStats
        : laneStats.filter(lane => lane.index !== lastSpawnLaneIndex);
    const effectivePool = lanePool.length > 0 ? lanePool : laneStats;
    const minCount = Math.min(...effectivePool.map(lane => lane.count));
    const leastCrowded = effectivePool.filter(lane => lane.count === minCount);
    const pickedLane = leastCrowded[Math.floor(Math.random() * leastCrowded.length)];
    const laneJitter = (Math.random() - 0.5) * 8;

    recentSpawnLaneIndexesRef.current = [...recentSpawnLaneIndexesRef.current.slice(-1), pickedLane.index];

    return {
      laneIndex: pickedLane.index,
      laneX: Math.min(92, Math.max(8, pickedLane.center + laneJitter)),
    };
  }, []);

  const createWord = useCallback(
    (currentWords: FallingWord[]): FallingWord => {
      const spawnOrder = spawnOrderRef.current;
      spawnOrderRef.current += 1;

      const lifelineSpawnOrder = 3 + (levelConfig.levelNumber % 4);

      if (!lifelineSpawnedRef.current && spawnOrder === lifelineSpawnOrder) {
        lifelineSpawnedRef.current = true;
        const lc = levelConfig.lifelineCollocation;
        usedCollocationKeysRef.current.add(collocationKey(lc.base, lc.target));
        const { laneIndex, laneX } = chooseSpawnLane(currentWords);
        const speed =
          Math.max(4.8, (Math.random() * 3.6 + 9.4) / levelConfig.fallingSpeedMultiplier) * 2;

        const word = {
          id: Math.random().toString(36),
          word: lc.target,
          matchBase: lc.base,
          laneIndex,
          laneX,
          speed,
          spawnedAt: Date.now(),
          spawnOrder,
          isLifeline: true,
          aimAttemptsLeft: MAX_AIM_ATTEMPTS_PER_FALLING_WORD,
        };

        rememberPhrase({
          phrase: `${lc.base} ${lc.target}`,
          translation: resolveTranslation(lc.base, lc.target),
          correct: false,
        });

        return word;
      }

      const effectivePool = activeCollocations.length > 0 ? activeCollocations : COLLOCATIONS;
      const lifelineKey = collocationKey(
        levelConfig.lifelineCollocation.base,
        levelConfig.lifelineCollocation.target
      );
      const uniquePool = effectivePool.filter(collocation => {
        const key = collocationKey(collocation.base, collocation.target);
        if (usedCollocationKeysRef.current.has(key)) return false;
        if (!lifelineSpawnedRef.current && key === lifelineKey) return false;
        return true;
      });
      const spawnPool = uniquePool.length > 0 ? uniquePool : effectivePool;
      const randomCollocation =
        spawnPool[Math.floor(Math.random() * Math.max(1, spawnPool.length))] ?? COLLOCATIONS[0];
      usedCollocationKeysRef.current.add(
        collocationKey(randomCollocation.base, randomCollocation.target)
      );
      const { laneIndex, laneX } = chooseSpawnLane(currentWords);
      const speed =
        Math.max(4.8, (Math.random() * 3.6 + 9.4) / levelConfig.fallingSpeedMultiplier) * 2;

      const word = {
        id: Math.random().toString(36),
        word: randomCollocation.target,
        matchBase: randomCollocation.base,
        laneIndex,
        laneX,
        speed,
        spawnedAt: Date.now(),
        spawnOrder,
        aimAttemptsLeft: MAX_AIM_ATTEMPTS_PER_FALLING_WORD,
      };

      rememberPhrase({
        phrase: `${randomCollocation.base} ${randomCollocation.target}`,
        translation: resolveTranslation(randomCollocation.base, randomCollocation.target),
        correct: false,
      });

      return word;
    },
    [
      activeCollocations,
      chooseSpawnLane,
      levelConfig.fallingSpeedMultiplier,
      levelConfig.levelNumber,
      levelConfig.lifelineCollocation,
      rememberPhrase,
      resolveTranslation,
    ]
  );

  // Keyboard controls
  useEffect(() => {
    if (!canRunGameplay) return;

    const pressedKeys = new Set<string>();
    const leftKeys = new Set(['a', 'j']);
    const rightKeys = new Set(['d', 'l']);
    const fireKeys = new Set(['w', 'i']);
    const moveStep = 0.9;

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      if (leftKeys.has(key) || rightKeys.has(key)) {
        pressedKeys.add(key);
        e.preventDefault();
      }

      if (fireKeys.has(key)) {
        e.preventDefault();
        if (!e.repeat) {
          handleSelectedFireRef.current();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      if (leftKeys.has(key) || rightKeys.has(key)) {
        pressedKeys.delete(key);
      }
    };

    const moveInterval = setInterval(() => {
      setRobotPosition(prev => {
        const movingLeft = Array.from(leftKeys).some(key => pressedKeys.has(key));
        const movingRight = Array.from(rightKeys).some(key => pressedKeys.has(key));

        if (movingLeft && !movingRight) return Math.max(5, prev - moveStep);
        if (movingRight && !movingLeft) return Math.min(95, prev + moveStep);
        return prev;
      });
    }, 16);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      clearInterval(moveInterval);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [canRunGameplay]);

  useEffect(() => {
    if (!canRunGameplay) return;

    const interval = setInterval(() => {
      setFallingWords(prev => {
        if (prev.length >= maxWordsOnScreen) return prev;
        return [...prev, createWord(prev)];
      });
    }, spawnIntervalMs);

    return () => clearInterval(interval);
  }, [canRunGameplay, createWord, maxWordsOnScreen, spawnIntervalMs]);

  useEffect(() => {
    if (!canRunGameplay) return;
    if (fallingWords.length >= minWordsOnScreen) return;

    setFallingWords(prev => {
      if (prev.length >= minWordsOnScreen) return prev;
      const needCount = minWordsOnScreen - prev.length;
      const nextWords = [...prev];
      for (let i = 0; i < needCount; i += 1) {
        nextWords.push(createWord(nextWords));
      }
      return nextWords;
    });
  }, [canRunGameplay, createWord, fallingWords.length, minWordsOnScreen]);

  useEffect(() => {
    if (!canRunGameplay) return;

    const moveInterval = setInterval(() => {
      setFallingWords(prev => {
        const updated = [...prev];

        const wordsHitGround = updated.filter(word => {
          if (resolvingTargetIds.has(word.id)) {
            return false;
          }

          const element = document.getElementById(`word-${word.id}`);
            if (element) {
              const rect = element.getBoundingClientRect();
              return rect.bottom >= viewportSize.height - playfieldFloorOffset;
            }
            return false;
          });

        if (wordsHitGround.length > 0) {
          wordsHitGround.forEach(word => {
            const col = activeCollocations.find(
              c => c.base === word.matchBase && c.target === word.word
            );
            if (col) {
              const phrase = `${col.base} ${col.target}`;
              rememberPhrase({
                phrase,
                translation: resolveTranslation(col.base, col.target),
                correct: false,
              });
            }
          });

          setLives(l => {
            const newLives = Math.max(0, l - wordsHitGround.length);
            livesRef.current = newLives;

            if (newLives <= 0) {
              finishRound('failed');
            } else {
              playGameSound('invalid');
            }

            return newLives;
          });
          return updated.filter(word => {
            const element = document.getElementById(`word-${word.id}`);
            if (element) {
              const rect = element.getBoundingClientRect();
              return rect.bottom < viewportSize.height - playfieldFloorOffset;
            }
            return true;
          });
        }

        return updated;
      });
    }, 50);

    return () => clearInterval(moveInterval);
  }, [
    activeCollocations,
    canRunGameplay,
    finishRound,
    playfieldFloorOffset,
    rememberPhrase,
    resolveTranslation,
    resolvingTargetIds,
    viewportSize.height,
  ]);

  /** Active target: oldest falling word that still has shots remaining. */
  const currentTarget = useMemo(() => {
    const candidates = fallingWords.filter(
      word => !resolvingTargetIds.has(word.id) && word.aimAttemptsLeft > 0
    );
    if (candidates.length === 0) return null;
    return [...candidates].sort((a, b) => a.spawnOrder - b.spawnOrder)[0] ?? null;
  }, [fallingWords, resolvingTargetIds]);

  const shootBubble = (baseWord: string) => {
    if (!canRunGameplay || hasIncomingResolution) return;

    const tw = currentTarget;
    if (!tw) return;
    if (resolvingTargetIds.has(tw.id)) return;

    const element = document.getElementById(`word-${tw.id}`);
    const rect = element?.getBoundingClientRect();
    if (!rect) return;

    if (tw.aimAttemptsLeft <= 0) {
      return;
    }

    const isCorrectBase = tw.matchBase === baseWord;

    setFallingWords(prev =>
      prev.map(w => (w.id === tw.id ? { ...w, aimAttemptsLeft: w.aimAttemptsLeft - 1 } : w))
    );

    setRobotPosition(tw.laneX);

    const robotX = (tw.laneX / 100) * viewportSize.width;
    const robotY = viewportSize.height - (playerBottomOffset + playerMouthOffset);
    const bulletBaseId = Math.random().toString(36);
    const targetX = rect.left + rect.width / 2;
    const targetY = rect.top + rect.height / 2;

    setIsShooting(true);
    setTimeout(() => setIsShooting(false), 120);

    setBullets(prev => [
      ...prev,
      {
        id: bulletBaseId,
        x: robotX,
        y: robotY,
        targetX,
        targetY,
        delay: 0,
        size: 64,
        opacity: 0.9,
        duration: BUBBLE_FLIGHT_DURATION_MS / 1000,
        sway: (Math.random() - 0.5) * 16,
        label: baseWord,
      },
    ]);

    playGameSound('select');

    if (!isCorrectBase) {
      window.setTimeout(() => {
        setBullets(prev => prev.filter(b => b.id !== bulletBaseId));
      }, BUBBLE_FLIGHT_DURATION_MS);
      return;
    }

    const resolvingId = `${bulletBaseId}-resolve`;

    const collocation = activeCollocations.find(
      c => c.base === tw.matchBase && c.target === tw.word
    );
    if (!collocation) {
      window.setTimeout(() => {
        setBullets(prev => prev.filter(b => b.id !== bulletBaseId));
      }, BUBBLE_FLIGHT_DURATION_MS);
      return;
    }

    const phrase = `${baseWord} ${tw.word}`;
    const isLifeline = Boolean(tw.isLifeline);
    const translationZh = resolveTranslation(collocation.base, collocation.target);

    playGameSound('match');
    setResolvingMatches(prev => [
      ...prev,
      {
        id: resolvingId,
        targetId: tw.id,
        baseWord,
        word: tw.word,
        phrase,
        translation: translationZh,
        x: targetX,
        y: targetY,
        phase: 'incoming',
      },
    ]);
    rememberPhrase({ phrase, translation: translationZh, correct: true });

    let clearsLevel = false;

    if (isLifeline) {
      setLives(l => {
        const next = Math.min(MAX_LIVES, l + 1);
        livesRef.current = next;
        return next;
      });
    } else {
      const nextCompletedPhrases = completedPhrasesRef.current + 1;
      completedPhrasesRef.current = nextCompletedPhrases;
      setCompletedPhrases(nextCompletedPhrases);

      clearsLevel = nextCompletedPhrases >= levelConfig.targetCompletedPhrases;

      if (clearsLevel) {
        setGameActive(false);
      }
    }

    window.setTimeout(() => {
      setBullets(prev => prev.filter(b => b.id !== bulletBaseId));
      setFallingWords(prev => prev.filter(word => word.id !== tw.id));
      setResolvingMatches(prev =>
        prev.map(match => (match.id === resolvingId ? { ...match, phase: 'merged' } : match))
      );
    }, BUBBLE_FLIGHT_DURATION_MS);

    window.setTimeout(() => {
      const floatingId = `${bulletBaseId}-phrase`;
      setResolvingMatches(prev => prev.filter(match => match.id !== resolvingId));
      setFloatingPhrases(prev => [
        ...prev,
        {
          id: floatingId,
          phrase,
          translation: translationZh,
          x: targetX,
          y: targetY,
          isLifeline,
        },
      ]);

      if (clearsLevel) {
        window.setTimeout(() => {
          finishRound('cleared');
        }, CLEAR_PAYOFF_HOLD_MS);
      }

      window.setTimeout(() => {
        setFloatingPhrases(prev => prev.filter(item => item.id !== floatingId));
      }, PHRASE_BUBBLE_DURATION_MS);
    }, BUBBLE_FLIGHT_DURATION_MS + MERGE_STAGE_DURATION_MS);
  };

  const fireBaseWord = (base: string) => {
    if (!canRunGameplay || hasIncomingResolution) return;

    shootBubble(base);
  };

  const handleBaseSelect = (base: string) => {
    if (!canRunGameplay || hasIncomingResolution) return;

    setSelectedBase(base);
    fireBaseWord(base);
  };

  handleSelectedFireRef.current = () => {
    if (!canRunGameplay || hasIncomingResolution || selectedBase === null) return;
    fireBaseWord(selectedBase);
  };

  return (
      <div className="relative h-dvh min-h-dvh w-full overflow-hidden ocean-deep-bg">
      <div className="absolute inset-0 ocean-caustics opacity-70" />
      <div className="absolute inset-0 ocean-current opacity-18" />

      <div className="absolute left-2.5 top-2.5 z-20 w-[calc(100vw-5.75rem)] max-w-72 sm:left-3 sm:top-3 sm:w-[calc(100vw-11.5rem)] sm:max-w-80 md:left-4 md:top-4">
        <div className="rounded-2xl border border-border bg-background/78 px-3 py-2.5 shadow-lg backdrop-blur-sm sm:px-3.5 sm:py-3 md:px-4">
          <div className="min-w-0">
            <p className="data-text text-xs font-bold tracking-[0.12em] text-foreground sm:text-sm md:text-base">
              Level {levelConfig.levelNumber}
            </p>
            <div className="mt-2 sm:mt-3">
              <p className="data-text text-xs font-bold tracking-[0.12em] text-foreground sm:text-sm md:text-base">Goal</p>
              <p className="data-text mt-0.5 text-base font-semibold text-foreground sm:mt-1 sm:text-lg md:text-xl">
                {completedPhrases}
                <span className="mx-1.5 text-muted-foreground">/</span>
                <span className="text-sm text-muted-foreground sm:text-base md:text-lg">{levelConfig.targetCompletedPhrases}</span>
              </p>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between gap-3 data-text sm:mt-3">
            <span className="text-xs font-bold tracking-[0.12em] text-foreground sm:text-sm md:text-base">Health</span>
            <span className="text-xs font-semibold tracking-normal text-foreground sm:text-sm md:text-base">{lives}/{MAX_LIVES}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary/85 sm:mt-2">
            <div
              className="h-full rounded-full bg-gradient-to-r from-success via-accent to-primary transition-[width] duration-300"
              style={{ width: `${healthPercent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="absolute right-2.5 top-2.5 z-20 flex flex-col gap-1.5 sm:right-3 sm:top-3 sm:gap-2 md:right-4 md:top-4">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9 rounded-full border-border bg-background/82 shadow-md backdrop-blur-sm sm:size-10"
          aria-label="Levels"
          title="Levels"
          onClick={() => {
            setProgressOpen(true);
          }}
        >
          <LayoutGrid className="size-4.5 sm:size-5" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9 rounded-full border-border bg-background/82 shadow-md backdrop-blur-sm sm:size-10"
          aria-label="Help"
          onClick={() => {
            setHelpOpen(true);
          }}
        >
          <CircleHelp className="size-4.5 sm:size-5" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9 rounded-full border-border bg-background/82 shadow-md backdrop-blur-sm sm:size-10"
          aria-label="Settings"
          onClick={() => {
            setSettingsOpen(true);
          }}
        >
          <Settings className="size-4.5 sm:size-5" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9 rounded-full border-border bg-background/82 shadow-md backdrop-blur-sm sm:size-10"
          aria-label="Back to title"
          title="Back to title"
          onClick={() => {
            onQuitToHome();
          }}
        >
          <Home className="size-4.5 sm:size-5" />
        </Button>
      </div>

      <Sheet open={progressOpen} onOpenChange={setProgressOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md">
          <SheetHeader className="text-left">
            <SheetTitle>Levels</SheetTitle>
            <SheetDescription />
          </SheetHeader>
          <div className="mt-6 px-4 pb-6">
            <LevelProgressGrid
              totalLevels={totalLevels}
              completedLevels={completedLevels}
              currentLevel={levelConfig.levelNumber}
            />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={helpOpen} onOpenChange={setHelpOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md">
          <SheetHeader className="text-left">
            <SheetTitle>How to Play</SheetTitle>
            <SheetDescription />
          </SheetHeader>
          <div className="mt-6 px-4 pb-6">
            <HowToPlayRulesList />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md">
          <SheetHeader className="text-left">
            <SheetTitle>Settings</SheetTitle>
            <SheetDescription />
          </SheetHeader>
          <div className="mt-8 flex flex-col gap-8 px-4 pb-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="sound-toggle">Sound</Label>
              </div>
              <Switch
                id="sound-toggle"
                checked={soundOn}
                onCheckedChange={checked => {
                  setSoundOn(checked);
                  writeSoundEnabled(checked);
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <Label>Appearance</Label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={resolvedTheme === 'dark' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setTheme('dark');
                  }}
                >
                  Dark
                </Button>
                <Button
                  type="button"
                  variant={resolvedTheme === 'light' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setTheme('light');
                  }}
                >
                  Light
                </Button>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <motion.div
        className="absolute z-30 pointer-events-none"
        animate={{
          scaleX: isShooting ? 1.08 : 1,
          scaleY: isShooting ? 0.92 : 1,
          y: isShooting ? -3 : [0, -6, 0, 4, 0],
          rotate: [0, 1.6, 0, -1.6, 0],
        }}
        transition={
          isShooting
            ? { duration: 0.1, ease: 'easeOut' }
            : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
        }
        style={{ bottom: `${playerBottomOffset}px`, left: `${robotPosition}%`, transform: 'translateX(-50%)' }}
      >
        <motion.div
          animate={{ x: [0, 1.5, 0, -1.5, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          className="relative h-32 w-20 origin-bottom scale-[0.82] sm:scale-100"
        >
          <div
            className="absolute bottom-1 left-1/2 h-4 w-12 -translate-x-1/2 rounded-full bg-background/45 blur-md"
          />
          <motion.div
            className="absolute left-1/2 top-0 h-5 w-4 -translate-x-1/2"
            animate={{ scaleY: [0.5, 1, 0.58], y: [0, -1, 0] }}
            transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformOrigin: 'center bottom' }}
          >
            <div className="absolute inset-x-0 bottom-0 h-3 rounded-t-full border border-primary/55 bg-background/78 shadow-sm" />
          </motion.div>
          <motion.div
            className="absolute bottom-0 left-1/2 h-11 w-12 -translate-x-1/2"
            animate={{ rotate: [0, 10, 0, -10, 0], scaleX: [1, 0.94, 1.02, 1] }}
            transition={{ duration: 0.82, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformOrigin: 'center top' }}
          >
            <div
              className="absolute inset-x-1 top-0 h-10 border border-accent/40 bg-gradient-to-b from-accent/35 via-secondary to-secondary/95 shadow-md"
              style={{ clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }}
            />
            <div className="absolute left-1/2 top-1 h-7 w-px -translate-x-1/2 bg-accent/35" />
          </motion.div>
          <div className="absolute left-1/2 top-4 h-24 w-14 -translate-x-1/2 overflow-hidden rounded-full border border-accent/55 bg-gradient-to-b from-accent/35 via-card to-secondary shadow-xl">
            <div className="absolute inset-x-2 top-3 h-4 rounded-full bg-white/18 blur-sm" />
            <div className="absolute inset-x-4 top-8 h-9 rounded-full bg-primary/10 blur-[1px]" />
            <div className="absolute inset-y-3 left-1/2 w-2 -translate-x-1/2 rounded-full bg-white/10 blur-[0.5px]" />
            <div className="absolute inset-x-2 bottom-0 h-8 bg-secondary/60" style={{ clipPath: 'ellipse(68% 100% at 50% 100%)' }} />
          </div>
          <div className="absolute left-1/2 top-10 h-11 w-7 -translate-x-1/2 rounded-full border border-primary/35 bg-primary/12 blur-[0.2px]" />
          <motion.div
            className="absolute left-1/2 top-3 h-7 w-8 -translate-x-1/2"
            animate={{ rotate: [-8, 10, -8], y: [0, -1, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformOrigin: 'center bottom' }}
          >
            <div
              className="absolute inset-0 border border-accent/35 bg-accent/18"
              style={{ clipPath: 'polygon(50% 0, 100% 100%, 64% 82%, 36% 82%, 0 100%)' }}
            />
          </motion.div>
          <motion.div
            className="absolute left-1 top-[3.6rem] h-8 w-7"
            animate={{ rotate: [16, -8, 16], x: [0, -1, 0] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformOrigin: 'right top' }}
          >
            <div
              className="absolute inset-0 border border-accent/30 bg-accent/12"
              style={{ clipPath: 'polygon(100% 0, 0 48%, 20% 100%, 86% 80%)' }}
            />
          </motion.div>
          <motion.div
            className="absolute right-1 top-[3.6rem] h-8 w-7"
            animate={{ rotate: [-16, 8, -16], x: [0, 1, 0] }}
            transition={{ duration: 1.45, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformOrigin: 'left top' }}
          >
            <div
              className="absolute inset-0 border border-accent/30 bg-accent/12"
              style={{ clipPath: 'polygon(0 0, 100% 48%, 80% 100%, 14% 80%)' }}
            />
          </motion.div>
          <div className="absolute left-1/2 top-7 h-4 w-4 -translate-x-1/2 rounded-full border border-foreground/20 bg-foreground shadow-sm" />
          <div className="absolute left-1/2 top-[1.95rem] h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-background" />
          <div className="absolute left-1/2 top-[2.7rem] h-5 w-px -translate-x-1/2 bg-accent/35" />
          <div className="absolute left-1/2 top-[4.55rem] h-9 w-6 -translate-x-1/2 rounded-full border border-primary/18 opacity-80" />
        </motion.div>
      </motion.div>

      <AnimatePresence>
        {fallingWords.map(word => (
          <motion.div
            key={word.id}
            id={`word-${word.id}`}
            initial={{ y: -50 }}
            animate={{ y: viewportSize.height }}
            transition={{ duration: word.speed, ease: 'linear' }}
            className="absolute z-[25]"
            style={{ left: `${word.laneX}%` }}
          >
            {currentTarget?.id === word.id ? (
              <div
                className={
                  word.isLifeline
                    ? 'relative flex min-h-14 min-w-14 max-w-[min(88vw,20rem)] -translate-x-1/2 items-center justify-center rounded-full border-2 border-amber-300/80 px-4 py-2 text-center text-base font-semibold text-amber-950 shadow-xl backdrop-blur-sm dark:text-amber-50 md:min-h-16 md:min-w-16 md:px-5 md:text-lg'
                    : 'relative flex min-h-14 min-w-14 max-w-[min(88vw,20rem)] -translate-x-1/2 items-center justify-center rounded-full border border-primary/45 px-4 py-2 text-center text-base font-semibold text-primary-foreground shadow-xl backdrop-blur-sm md:min-h-16 md:min-w-16 md:px-5 md:text-lg'
                }
                style={{
                  background: word.isLifeline ? LIFELINE_FALLING_BUBBLE_BG : SHOOT_STYLE_BUBBLE_BG,
                  boxShadow: word.isLifeline ? LIFELINE_FALLING_BUBBLE_SHADOW : SHOOT_STYLE_BUBBLE_SHADOW,
                }}
              >
                <span
                  className={`absolute -right-1 -top-1 z-20 flex min-w-7 items-center justify-center rounded-full border px-1.5 py-0.5 text-[0.65rem] font-bold tabular-nums shadow-md backdrop-blur-sm md:text-xs ${
                    word.isLifeline
                      ? 'border-amber-400/70 bg-amber-950/85 text-amber-50'
                      : 'border-border bg-background/88 text-foreground'
                  }`}
                  title="Shots left for this target"
                  aria-label={`Shots remaining for this word: ${word.aimAttemptsLeft}`}
                >
                  {word.aimAttemptsLeft}
                </span>
                <motion.div
                  className="absolute inset-2 rounded-full border border-white/25"
                  animate={{ scale: [0.9, 1.06, 0.94], opacity: [0.2, 0.48, 0.16] }}
                  transition={{ duration: 0.65, repeat: Infinity, ease: 'easeInOut' }}
                />
                <div
                  className={
                    word.isLifeline
                      ? 'absolute inset-1 rounded-full border border-amber-200/35'
                      : 'absolute inset-1 rounded-full border border-accent/25 bg-white/[0.06]'
                  }
                />
                <div
                  className={
                    word.isLifeline
                      ? 'absolute left-[16%] top-[16%] h-3.5 w-3.5 rounded-full bg-white/80 blur-[1px]'
                      : 'absolute left-[18%] top-[16%] h-4 w-4 rounded-full bg-white/72 blur-[1px]'
                  }
                />
                <div
                  className={
                    word.isLifeline
                      ? 'absolute bottom-[18%] right-[17%] h-2 w-2 rounded-full bg-orange-200/50'
                      : 'absolute bottom-[20%] right-[19%] h-2.5 w-2.5 rounded-full bg-accent/45'
                  }
                />
                <div className="relative z-10 max-w-[18rem] px-2 text-center text-sm font-semibold leading-tight drop-shadow-[0_1px_0_rgba(10,10,35,0.35)] md:text-[0.95rem]">
                  {word.word}
                </div>
              </div>
            ) : (
              <div className="relative -translate-x-1/2 text-center text-base font-semibold text-foreground/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] md:text-lg">
                {word.word}
              </div>
            )}
          </motion.div>
        ))}
      </AnimatePresence>

      <AnimatePresence>
        {resolvingMatches
          .filter(match => match.phase === 'merged')
          .map(match => (
          <motion.div
            key={match.id}
            initial={{ x: match.x, y: match.y, opacity: 0, scale: 0.9 }}
            animate={{ x: match.x, y: match.y, opacity: 1, scale: [0.9, 1.04, 1.01] }}
            exit={{ opacity: 0, scale: 1.08 }}
            transition={{ duration: MERGE_STAGE_DURATION_MS / 1000, ease: 'easeOut' }}
            className="absolute pointer-events-none z-[35]"
            style={{ left: 0, top: 0 }}
          >
            <div className="relative h-28 w-52 -translate-x-1/2 -translate-y-1/2 md:h-32 md:w-60">
              <div className="absolute inset-x-6 inset-y-4 rounded-full bg-primary/18 blur-xl" />
              <motion.div
                className="absolute bottom-1 left-2 flex size-20 items-center justify-center rounded-full border border-primary/50 bg-background/88 px-3 text-center text-sm font-semibold text-primary shadow-lg backdrop-blur-sm md:size-24 md:text-base"
                animate={{ x: [12, 6, 4], y: [8, 2, 0], scale: [0.92, 1.02, 1] }}
                transition={{ duration: MERGE_STAGE_DURATION_MS / 1000, ease: 'easeOut' }}
              >
                <div className="absolute inset-1 rounded-full border border-white/18" />
                <div className="relative z-10 leading-tight">{match.baseWord}</div>
              </motion.div>
              <motion.div
                className="absolute right-2 top-1 flex h-24 w-36 items-center justify-center rounded-full border border-primary/60 bg-card/92 px-6 text-center text-lg font-semibold text-foreground shadow-[0_0_0_2px_color-mix(in_srgb,var(--primary)_24%,transparent),0_18px_40px_color-mix(in_srgb,var(--primary)_18%,transparent)] backdrop-blur-sm md:h-28 md:w-40 md:text-xl"
                animate={{ x: [-10, -4, 0], scale: [0.98, 1.04, 1.02] }}
                transition={{ duration: MERGE_STAGE_DURATION_MS / 1000, ease: 'easeOut' }}
              >
                <div className="absolute inset-1 rounded-full border border-white/20" />
                <div className="absolute left-[14%] top-[18%] h-3.5 w-3.5 rounded-full bg-white/70 blur-[1px]" />
                <div className="relative z-10 leading-tight">{match.word}</div>
              </motion.div>
              <div className="absolute inset-x-[4.1rem] top-[2.65rem] h-10 rounded-full bg-card/88 shadow-[0_0_0_1px_color-mix(in_srgb,var(--primary)_20%,transparent)] backdrop-blur-sm md:inset-x-[4.5rem] md:top-[3rem] md:h-11" />
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      <AnimatePresence>
        {bullets.map(bullet => (
          <motion.div
            key={bullet.id}
            initial={{ x: bullet.x, y: bullet.y }}
            animate={{
              x: [bullet.x, bullet.x + bullet.sway, bullet.targetX],
              y: [bullet.y, (bullet.y + bullet.targetY) / 2 - 14, bullet.targetY],
              scale: [0.82, 1.08, 0.98],
              opacity: [0, bullet.opacity, bullet.opacity * 0.8],
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: bullet.duration, ease: 'easeOut', delay: bullet.delay, times: [0, 0.62, 1] }}
            className="absolute pointer-events-none z-30 -translate-x-1/2 -translate-y-1/2"
            style={{ left: 0, top: 0 }}
          >
            <div
              className="relative flex items-center justify-center rounded-full border border-primary/45 font-semibold text-primary-foreground shadow-xl backdrop-blur-sm"
              style={{
                width: `${bullet.size}px`,
                height: `${bullet.size}px`,
                background: SHOOT_STYLE_BUBBLE_BG,
                boxShadow: SHOOT_STYLE_BUBBLE_SHADOW,
              }}
            >
              <motion.div
                className="absolute inset-2 rounded-full border border-white/25"
                animate={{ scale: [0.9, 1.06, 0.94], opacity: [0.24, 0.52, 0.18] }}
                transition={{ duration: 0.65, repeat: Infinity, ease: 'easeInOut' }}
              />
              <div className="absolute inset-1 rounded-full border border-accent/25 bg-white/[0.06]" />
              <div className="absolute left-[18%] top-[16%] h-4 w-4 rounded-full bg-white/72 blur-[1px]" />
              <div className="absolute bottom-[20%] right-[19%] h-2.5 w-2.5 rounded-full bg-accent/45" />
              <div className="relative z-10 max-w-[78%] px-2 text-center text-sm font-semibold leading-tight text-primary-foreground drop-shadow-[0_1px_0_rgba(10,10,35,0.35)] md:text-[0.95rem]">
                {bullet.label}
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      <AnimatePresence>
        {floatingPhrases.map(item => (
          <motion.div
            key={item.id}
            initial={{ x: item.x, y: item.y, opacity: 0, scale: 0.85 }}
            animate={{ x: item.x, y: item.y - 220, opacity: [0, 1, 1, 0], scale: [0.85, 1, 1.02, 1.04] }}
            exit={{ opacity: 0 }}
            transition={{ duration: PHRASE_BUBBLE_DURATION_MS / 1000, ease: 'easeOut' }}
            className="absolute pointer-events-none z-40"
            style={{ left: 0, top: 0 }}
          >
            <div
              className={
                item.isLifeline
                  ? 'relative inline-flex min-w-[12.5rem] max-w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-amber-300/90 bg-gradient-to-br from-amber-500/58 via-amber-600/42 to-amber-950/55 px-7 py-4 text-center shadow-[0_0_0_1px_rgba(251,191,36,0.45),0_20px_48px_rgba(245,158,11,0.32)] backdrop-blur-sm md:min-w-[14rem] md:px-9 md:py-5'
                  : 'relative inline-flex min-w-[11rem] max-w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border border-success/55 bg-card/88 px-7 py-4 text-center shadow-xl backdrop-blur-sm md:px-9 md:py-5'
              }
            >
              <div
                className={
                  item.isLifeline
                    ? 'absolute inset-2 rounded-full border border-amber-200/28'
                    : 'absolute inset-2 rounded-full border border-white/22'
                }
              />
              <div
                className={
                  item.isLifeline
                    ? 'absolute left-[14%] top-[14%] h-4 w-4 rounded-full bg-amber-200/85 blur-[1px]'
                    : 'absolute left-[14%] top-[14%] h-4 w-4 rounded-full bg-white/65 blur-[1px]'
                }
              />
              <div
                className={
                  item.isLifeline
                    ? 'absolute bottom-[16%] right-[16%] h-2.5 w-2.5 rounded-full bg-orange-300/40'
                    : 'absolute bottom-[16%] right-[16%] h-2.5 w-2.5 rounded-full bg-success/32'
                }
              />
              <div
                className={
                  item.isLifeline
                    ? 'relative z-10 max-w-[20rem] px-1 text-base font-semibold leading-tight text-amber-950 dark:text-amber-50 md:text-lg'
                    : 'relative z-10 max-w-[20rem] px-1 text-base font-semibold leading-tight text-success md:text-lg'
                }
              >
                {item.phrase}
              </div>
              {!item.isLifeline ? (
                <div className="relative z-10 mt-2 max-w-[19rem] px-1 text-sm leading-tight text-muted-foreground md:text-base">
                  {item.translation || '（释义加载中）'}
                </div>
              ) : null}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      <div className="absolute bottom-2.5 left-1/2 z-40 w-[calc(100vw-1rem)] max-w-[48rem] -translate-x-1/2 rounded-2xl border border-border bg-background/84 p-2.5 shadow-2xl backdrop-blur-md sm:bottom-3 sm:w-[95vw] sm:p-3 md:bottom-4 md:p-3.5">
        <div className="overflow-x-auto pb-1">
          <div className="mx-auto min-w-full">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-2.5">
              {baseWords.map(base => (
                <button
                  key={base}
                  onClick={() => handleBaseSelect(base)}
                  disabled={!canRunGameplay}
                  aria-pressed={selectedBase === base}
                  className={`min-h-11 rounded-lg border px-2 py-1.5 text-xs font-semibold leading-tight transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-12 sm:px-3 sm:py-2 sm:text-sm md:min-h-14 md:px-4 md:text-base ${
                    selectedBase === base
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary text-foreground hover:bg-card'
                  }`}
                >
                  {base}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
