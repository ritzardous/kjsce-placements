import { useEffect, useRef, type CSSProperties } from 'react';
import '../styles/experience-like.css';

export function ExperienceLike({ liked, count, disabled, busy, onToggle }: {
  liked: boolean;
  count: number;
  disabled: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  const countText = useRef<HTMLSpanElement>(null);
  const previousCount = useRef(count);
  const number = count.toLocaleString('en-IN');
  const label = liked ? 'Unlike' : 'Like';
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const direction = Math.sign(count - previousCount.current);
    previousCount.current = count;
    if (direction && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const animation = countText.current?.animate(
        [{ transform: `translateY(${direction * 100}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 380, easing: 'linear(0, 0.041, 0.144, 0.280, 0.429, 0.575, 0.708, 0.822, 0.913, 0.982, 1.031, 1.062, 1.078, 1.083, 1.080, 1.072, 1.061, 1.049, 1.036, 1.025, 1)' },
      );
      return () => animation?.cancel();
    }
  }, [count]);

  return <button ref={button} type="button" className="experience-like" disabled={disabled}
    aria-disabled={busy || disabled} aria-busy={busy} aria-pressed={liked}
    aria-label={`${label} experience (${number})`}
    onClick={() => {
      if (busy) return;
      button.current?.removeAttribute('data-burst');
      if (!liked && button.current) {
        // Restart the burst on a later re-like without animating initial snapshots.
        void button.current.offsetWidth;
        button.current.dataset.burst = 'true';
      }
      onToggle();
    }}>
    <span className="experience-like-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M12 21 3.8 13a5.3 5.3 0 0 1 7.5-7.5l.7.7.7-.7a5.3 5.3 0 0 1 7.5 7.5Z"/>
      </svg>
      {Array.from({ length: 8 }, (_, index) =>
        <i key={index} style={{ '--burst-angle': `${index * 45}deg` } as CSSProperties}/>)}
    </span>
    <span className="experience-like-number" aria-hidden="true"><span ref={countText}>{number}</span></span>
  </button>;
}
