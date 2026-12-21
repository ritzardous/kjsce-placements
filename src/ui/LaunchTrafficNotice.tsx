import { useEffect, useState } from 'react';

const recoveryTime = '2026-12-22T13:30:00+05:30';
const expiresAt = Date.parse(recoveryTime);

export function LaunchTrafficNotice() {
  const [visible, setVisible] = useState(() => Date.now() < expiresAt);
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;
  return (
    <aside className="launch-traffic-notice" aria-label="Temporary service update">
      <span aria-hidden="true">✳</span>
      <p><strong>Turns out, we placed too well.</strong> Launch traffic may slow or pause some features. We’re on it and expect to be back by <time dateTime={recoveryTime}>1:30 PM IST on 22 Dec</time>.</p>
    </aside>
  );
}
