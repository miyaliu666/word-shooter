import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleHelp } from 'lucide-react';

import { COLLOCATIONS } from './data/collocations';
import GameScreen, { type LevelConfig, type RoundSummary } from './components/GameScreen';
import ResultsScreen from './components/ResultsScreen';
import { Button } from './components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './components/ui/dialog';
import { HowToPlayRulesList } from './content/HowToPlayRules';

type GameState = 'start' | 'playing' | 'results';
type CampaignOutcome = 'cleared' | 'failed' | 'campaign-complete';

const TOTAL_LEVELS = 30;
/** Phrase goal per level (lifeline matches do not count). */
const PHRASE_GOAL_PER_LEVEL = 10;
const COMPLETED_LEVELS_STORAGE_KEY = 'collocation-shooter-completed-levels';

function readCompletedLevelsFromStorage(): Set<number> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(COMPLETED_LEVELS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((n): n is number => typeof n === 'number' && n >= 1 && n <= TOTAL_LEVELS)
    );
  } catch {
    return new Set();
  }
}

function persistCompletedLevels(levels: Set<number>) {
  const sorted = [...levels].sort((a, b) => a - b);
  localStorage.setItem(COMPLETED_LEVELS_STORAGE_KEY, JSON.stringify(sorted));
}

type CurrentResult = Omit<RoundSummary, 'outcome'> & {
  outcome: CampaignOutcome;
};

function createCampaignLevels(): LevelConfig[] {
  const n = COLLOCATIONS.length;
  return Array.from({ length: TOTAL_LEVELS }, (_, index) => ({
    levelNumber: index + 1,
    targetCompletedPhrases: PHRASE_GOAL_PER_LEVEL,
    spawnIntervalMs: Math.max(1600, 3200 - index * 45),
    fallingSpeedMultiplier: 1 + index * 0.025,
    maxWordsOnScreen: Math.min(7, 4 + Math.floor(index / 6)),
    minWordsOnScreen: Math.min(4, 2 + Math.floor(index / 10)),
    lifelineCollocation: COLLOCATIONS[(index * 19 + 11) % n]!,
  }));
}

function StartScreen({ onPlayLevel }: { onPlayLevel: (level: number) => void }) {
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <div className="ocean-surface-bg relative flex h-dvh min-h-dvh w-full items-center justify-center overflow-hidden px-4 py-8 sm:px-6 sm:py-10">
      <div className="absolute inset-0 ocean-caustics opacity-70" />
      <div className="absolute inset-0 ocean-current opacity-20" />

      <div className="relative z-10 mx-auto flex w-full max-w-md flex-col items-center gap-10 rounded-[2.2rem] border border-border/80 bg-card/78 px-8 py-12 text-center shadow-2xl backdrop-blur-md sm:gap-12 sm:px-10 sm:py-14">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-2 top-2 size-9 text-muted-foreground hover:bg-background/40 hover:text-foreground sm:right-3 sm:top-3 sm:size-10"
          aria-label="How to play"
          title="How to play"
          onClick={() => {
            setRulesOpen(true);
          }}
        >
          <CircleHelp className="size-[1.15rem] sm:size-5" />
        </Button>

        <h1 className="data-text mx-auto flex w-full min-w-0 max-w-full flex-row flex-nowrap items-center justify-center gap-x-1.5 px-10 text-[clamp(1.2rem,5.5vmin,2.65rem)] font-semibold tracking-tight text-foreground sm:gap-x-2.5 sm:px-12 sm:tracking-[0.06em] md:text-[clamp(1.65rem,4.2vmin,2.85rem)] md:tracking-[0.1em]">
          <span className="shrink-0">Word</span>
          <span className="shrink-0">Shooter</span>
        </h1>

        <Button
          type="button"
          onClick={() => {
            onPlayLevel(1);
          }}
          size="lg"
          className="data-text min-w-40 px-10 py-3 text-sm tracking-[0.16em]"
        >
          Start
        </Button>
      </div>

      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent className="max-h-[min(32rem,85vh)] gap-0 overflow-y-auto sm:max-w-lg">
          <DialogHeader className="text-left">
            <DialogTitle>How to Play</DialogTitle>
            <DialogDescription className="sr-only">Gameplay rules and lifeline behavior.</DialogDescription>
          </DialogHeader>
          <div className="mt-4 pr-1">
            <HowToPlayRulesList />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function App() {
  const campaignLevels = useMemo(() => createCampaignLevels(), []);
  const [gameState, setGameState] = useState<GameState>('start');
  const [currentLevel, setCurrentLevel] = useState(1);
  const [currentResults, setCurrentResults] = useState<CurrentResult | null>(null);
  const [completedLevels, setCompletedLevels] = useState<Set<number>>(readCompletedLevelsFromStorage);

  useEffect(() => {
    setCompletedLevels(readCompletedLevelsFromStorage());
  }, []);

  const markLevelCompleted = useCallback((levelNumber: number) => {
    setCompletedLevels(prev => {
      if (prev.has(levelNumber)) return prev;
      const next = new Set(prev);
      next.add(levelNumber);
      persistCompletedLevels(next);
      return next;
    });
  }, []);

  const currentLevelConfig = campaignLevels[currentLevel - 1] ?? campaignLevels[0];

  const handlePlayLevel = useCallback((level: number) => {
    const n = Math.min(TOTAL_LEVELS, Math.max(1, Math.floor(level)));
    setCurrentLevel(n);
    setCurrentResults(null);
    setGameState('playing');
  }, []);

  const handleRoundEnd = (result: RoundSummary) => {
    const outcome: CampaignOutcome =
      result.outcome === 'cleared' && result.levelNumber === TOTAL_LEVELS
        ? 'campaign-complete'
        : result.outcome;

    const nextResults: CurrentResult = {
      ...result,
      outcome,
    };

    if (outcome === 'cleared' || outcome === 'campaign-complete') {
      markLevelCompleted(result.levelNumber);
    }

    setCurrentResults(nextResults);
    setGameState('results');
  };

  const handleRetryLevel = () => {
    setCurrentResults(null);
    setGameState('playing');
  };

  const handleQuitToHome = useCallback(() => {
    setCurrentResults(null);
    setGameState('start');
  }, []);

  const handleAdvance = () => {
    if (!currentResults) {
      setGameState('start');
      return;
    }

    if (currentResults.outcome === 'campaign-complete') {
      setCurrentLevel(1);
      setCurrentResults(null);
      setGameState('playing');
      return;
    }

    if (currentResults.outcome === 'failed') {
      handleRetryLevel();
      return;
    }

    setCurrentLevel(level => Math.min(TOTAL_LEVELS, level + 1));
    setCurrentResults(null);
    setGameState('playing');
  };

  return (
    <div className="h-dvh min-h-dvh w-full overflow-hidden">
      {gameState === 'start' && <StartScreen onPlayLevel={handlePlayLevel} />}

      {gameState === 'playing' && currentLevelConfig && (
        <GameScreen
          key={`level-${currentLevel}`}
          levelConfig={currentLevelConfig}
          totalLevels={TOTAL_LEVELS}
          completedLevels={completedLevels}
          onRoundEnd={handleRoundEnd}
          onQuitToHome={handleQuitToHome}
        />
      )}

      {gameState === 'results' && currentResults && (
        <ResultsScreen
          outcome={currentResults.outcome}
          levelNumber={currentResults.levelNumber}
          completedPhrases={currentResults.completedPhrases}
          targetCompletedPhrases={currentResults.targetCompletedPhrases}
          phrases={currentResults.phrases}
          onPrimaryAction={handleAdvance}
        />
      )}
    </div>
  );
}
