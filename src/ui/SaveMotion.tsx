import '../styles/save-motion.css';

export type SavePhase = 'idle' | 'saving' | 'saved' | 'removed' | 'error';

export function SaveMotion({ phase }: { phase: SavePhase }) {
  return <span className="save-motion" data-phase={phase} aria-hidden="true">
    <svg className="save-motion-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <path className="save-motion-shackle" d="M8 12V8a4 4 0 0 1 8 0v4" />
      <rect className="save-motion-body" x="5.5" y="11" width="13" height="10" rx="2" />
      <path d="M12 15.5v1" />
    </svg>
  </span>;
}
