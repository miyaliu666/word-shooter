import { useMemo } from 'react';
import { motion } from 'motion/react';

import { Button } from './ui/button';

type CampaignOutcome = 'cleared' | 'failed' | 'campaign-complete';

const FAILURE_FEEDBACK = [
  'Nice try! Give it another shot.',
  "So close! You'll get it next time.",
  "Don't give up! You're learning fast.",
  'Keep going! Every attempt makes you better.',
  'Good effort! Want to try again?',
  "You're getting there! One more go.",
  "It's okay! Even pros start somewhere.",
  "Almost had it! You're on the right track.",
  'Great attempt! Ready for round two?',
  "You're improving! Let's try one more.",
  'A brave effort! Want to continue?',
  'No worries! Progress takes practice.',
  'You can do this! Take another turn.',
  'Not quite, but I believe in you.',
  'Good hustle! Want to try a new strategy?',
  "You're closer than you think!",
  "It's a tough one! But you're tougher.",
  'Stay strong! The next one could be yours.',
  "That was a solid try! Let's go again.",
  "Keep that spirit! You're doing great.",
] as const;

const SUCCESS_FEEDBACK = [
  "Congratulations! You're a winner!",
  'Victory! Outstanding performance.',
  'Perfect! You crushed it.',
  'Amazing! Flawless execution.',
  'Brilliant! That was masterful.',
  "You're unstoppable! Incredible job.",
  'You nailed it! Pure skill.',
  'Epic win! Well played.',
  'Legendary! What a finish.',
  'Bravo! A textbook victory.',
  'Phenomenal! You owned that.',
  'World class! Perfectly done.',
  "You're a star! Total domination.",
  'Marvelous! That was impressive.',
  'Champion mode! Excellent work.',
  'A plus! Top tier gameplay.',
  'Splendid! You aced it.',
  "First class! You're a natural.",
  'Superb! A truly fantastic win.',
] as const;

interface ResultsScreenProps {
  outcome: CampaignOutcome;
  levelNumber: number;
  completedPhrases: number;
  targetCompletedPhrases: number;
  phrases: Array<{ phrase: string; translation: string; correct: boolean }>;
  onPrimaryAction: () => void;
}

const ACTION_LABELS: Record<CampaignOutcome, string> = {
  cleared: 'Next Level',
  failed: 'Try Again',
  'campaign-complete': 'Play Again',
};

export default function ResultsScreen({
  outcome,
  levelNumber,
  completedPhrases,
  targetCompletedPhrases,
  phrases,
  onPrimaryAction,
}: ResultsScreenProps) {
  const actionLabel = ACTION_LABELS[outcome];
  const passed = outcome === 'cleared' || outcome === 'campaign-complete';

  const feedbackLine = useMemo(() => {
    const pool = outcome === 'failed' ? FAILURE_FEEDBACK : SUCCESS_FEEDBACK;
    return pool[Math.floor(Math.random() * pool.length)]!;
  }, [outcome]);

  return (
    <div className="relative h-dvh min-h-dvh w-full overflow-auto px-3 py-4 sm:px-6 sm:py-8 ocean-surface-bg">
      <div className="absolute inset-0 ocean-caustics opacity-65" />
      <div className="absolute inset-0 ocean-current opacity-20" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="relative z-10 mx-auto w-full max-w-3xl"
      >
        <div className="space-y-4 rounded-2xl border border-border/80 bg-card/90 p-4 shadow-2xl backdrop-blur-md sm:space-y-5 sm:p-7 md:p-8">
          <header
            className={`rounded-xl border px-3 py-5 sm:px-6 sm:py-6 ${
              passed
                ? 'border-success/35 bg-gradient-to-b from-success/12 to-success/[0.04]'
                : 'border-border/70 bg-background/35'
            }`}
          >
            <div className="flex flex-col items-center gap-2 text-center">
              <p
                className={`data-text max-w-xl text-lg font-bold leading-snug tracking-tight sm:text-2xl md:max-w-2xl md:text-3xl ${
                  passed ? 'text-success' : 'text-foreground'
                }`}
              >
                {feedbackLine}
              </p>
            </div>
          </header>

          <div className="flex flex-col gap-0 overflow-hidden rounded-xl border border-border/60 bg-background/40 sm:flex-row sm:divide-x sm:divide-border/55">
            <div className="flex flex-1 flex-col justify-center px-4 py-4 sm:px-5 sm:py-5">
              <p className="data-text text-[11px] font-semibold tracking-wide text-muted-foreground">
                Level
              </p>
              <p className="data-text mt-1 text-3xl font-bold tabular-nums tracking-tight text-foreground sm:text-4xl">
                {levelNumber}
              </p>
            </div>
            <div className="h-px w-full bg-border/55 sm:hidden" aria-hidden />
            <div className="flex flex-1 flex-col justify-center px-4 py-4 sm:px-5 sm:py-5">
              <p className="data-text text-[11px] font-semibold tracking-wide text-muted-foreground">
                Goal
              </p>
              <p className="data-text mt-1 text-3xl font-bold tabular-nums tracking-tight text-foreground sm:text-4xl">
                {completedPhrases}
                <span className="mx-1.5 text-xl font-semibold text-muted-foreground sm:text-2xl">/</span>
                <span className="text-2xl font-semibold text-muted-foreground sm:text-3xl">
                  {targetCompletedPhrases}
                </span>
              </p>
            </div>
          </div>

          <section className="space-y-2">
            <h2 className="data-text px-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground">
              Phrase review
            </h2>
            {phrases.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/70 bg-background/30 px-5 py-10 text-center data-text text-sm font-medium text-muted-foreground sm:text-base">
                No phrases recorded for this run.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border/60 bg-background/35">
                <ul className="divide-y divide-border/45" role="list">
                  {phrases.map((item, index) => (
                    <motion.li
                      key={`${item.phrase}-${index}`}
                      role="listitem"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.14 + index * 0.035 }}
                    className={`flex border-l-[3px] px-3 py-3.5 sm:px-4 sm:py-4 ${
                        item.correct
                          ? 'border-l-success bg-success/[0.06]'
                          : 'border-l-muted-foreground/35 bg-background/25'
                      }`}
                    >
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-5">
                        <span
                          className={`data-text min-w-0 break-words text-sm font-semibold leading-snug sm:text-lg ${
                            item.correct ? 'text-success' : 'text-foreground'
                          }`}
                        >
                          {item.phrase}
                        </span>
                        <span
                          className={`data-text min-w-0 break-words text-sm leading-snug sm:text-lg ${
                            item.correct
                              ? 'text-success'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {item.translation || '（释义加载中）'}
                        </span>
                      </div>
                    </motion.li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.22 }}
          className="mt-5 flex flex-col items-center gap-3 text-center sm:mt-8 sm:flex-row sm:justify-center sm:gap-4"
        >
          <Button
            onClick={() => {
              onPrimaryAction();
            }}
            size="lg"
            className="h-auto min-w-[11rem] rounded-xl px-7 py-3 text-sm font-semibold tracking-[0.1em] sm:min-w-[12rem] sm:px-8 sm:py-4 sm:text-lg"
          >
            {actionLabel}
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}
