import { CheckIcon } from 'lucide-react';

interface LevelProgressGridProps {
  totalLevels: number;
  completedLevels: ReadonlySet<number>;
  /** Current level shown in the progress grid. */
  currentLevel?: number | null;
  /** Enables level selection from the grid. */
  onLevelSelect?: (level: number) => void;
}

export default function LevelProgressGrid({
  totalLevels,
  completedLevels,
  currentLevel,
  onLevelSelect,
}: LevelProgressGridProps) {
  const cells = Array.from({ length: totalLevels }, (_, i) => i + 1);

  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-2.5">
      {cells.map(n => {
        const done = completedLevels.has(n);
        const isCurrent = currentLevel === n;
        const baseClass = `relative flex min-h-[2.85rem] items-center justify-center rounded-xl border px-1.5 py-2 text-center transition-colors sm:min-h-0 sm:py-2 ${
          done ? 'border-success/40 bg-success/12' : 'border-border/80 bg-background/55'
        } ${isCurrent ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`;
        const completedIndicator = done ? (
          <span
            className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-success/35 text-success"
            aria-label="已完成"
          >
            <CheckIcon className="size-2.5 stroke-[3]" strokeLinecap="round" strokeLinejoin="round" aria-hidden />
          </span>
        ) : null;

        if (onLevelSelect) {
          return (
            <li key={n} className="contents">
              <button
                type="button"
                onClick={() => onLevelSelect(n)}
                className={`${baseClass} cursor-pointer hover:border-primary/50 hover:bg-background/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                {completedIndicator}
                <span className="data-text text-sm font-semibold text-foreground">{n}</span>
              </button>
            </li>
          );
        }

        return (
          <li key={n} className={baseClass}>
            {completedIndicator}
            <span className="data-text text-sm font-semibold text-foreground">{n}</span>
          </li>
        );
      })}
    </ul>
  );
}
