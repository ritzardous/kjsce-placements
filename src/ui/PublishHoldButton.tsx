import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AppIcon, type IconName } from './AppIcon';

const holdDuration = 1200;
const activationKey = (key: string) => key === ' ' || key === 'Enter';

export function PublishHoldButton({ children, className, disabled, onConfirm, progressIcon }: {
  children: ReactNode;
  className: string;
  disabled: boolean;
  onConfirm: () => void;
  progressIcon?: IconName;
}) {
  const [holding, setHolding] = useState(false);
  const press = useRef<{ timer: number; input: string | number } | null>(null);

  function cancel() {
    if (!press.current) return;
    clearTimeout(press.current.timer);
    press.current = null;
    setHolding(false);
  }

  function start(input: string | number) {
    if (disabled || press.current) return;
    setHolding(true);
    press.current = {
      input,
      timer: window.setTimeout(() => {
        cancel();
        onConfirm();
      }, holdDuration),
    };
  }

  useEffect(() => {
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      clearTimeout(press.current?.timer);
      press.current = null;
    };
  }, []);

  useEffect(() => { if (disabled) cancel(); }, [disabled]);

  return <button type="button" className={`${className} publish-press${progressIcon ? ' publish-press-ring' : ''}`} disabled={disabled}
    style={{ '--publish-hold-duration': `${holdDuration}ms` } as CSSProperties}
    data-holding={holding} aria-description="Hold down the button, Space, or Enter to confirm."
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      start(event.pointerId);
    }}
    onPointerMove={event => {
      if (press.current?.input !== event.pointerId) return;
      const {left, right, top, bottom} = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) cancel();
    }}
    onPointerLeave={event => { if (press.current?.input === event.pointerId) cancel(); }}
    onPointerUp={event => { if (press.current?.input === event.pointerId) cancel(); }}
    onPointerCancel={event => { if (press.current?.input === event.pointerId) cancel(); }}
    onLostPointerCapture={event => { if (press.current?.input === event.pointerId) cancel(); }}
    onContextMenu={event => { if (press.current) event.preventDefault(); }}
    onKeyDown={event => {
      if (!activationKey(event.key)) return;
      event.preventDefault();
      if (!event.repeat) start(event.key);
    }}
    onKeyUp={event => {
      if (!activationKey(event.key)) return;
      event.preventDefault();
      if (press.current?.input === event.key) cancel();
    }}
    onBlur={cancel}
  >{progressIcon && <span className="publish-press-indicator" aria-hidden="true">
    <svg viewBox="0 0 32 32" className="publish-press-meter" focusable="false">
      <circle cx="16" cy="16" r="14" />
      <circle className="publish-press-progress" cx="16" cy="16" r="14" pathLength="1" />
    </svg>
    <AppIcon name={progressIcon} />
  </span>}{children}</button>;
}
