export function HowToPlayRulesList() {
  return (
    <ol className="list-decimal space-y-4 pl-5 text-sm leading-relaxed text-foreground marker:font-medium">
      <li>
        Clear <strong>30 levels</strong>. Each level ends when you hit the phrase goal or your lives drop to <strong>0</strong>.
      </li>
      <li>
        Tap a word in the <strong>bottom bar</strong> to fire it at the current target.
      </li>
      <li>
        The highlighted bubble is the active target. You get <strong>2 shots</strong> for each target, and every shot counts.
      </li>
      <li>
        If a target hits the floor, you lose <strong>1 life</strong>. Match the amber <strong>lifeline</strong> word to gain <strong>+1 life</strong>.
        Lifeline matches do not count toward the goal.
      </li>
    </ol>
  );
}
