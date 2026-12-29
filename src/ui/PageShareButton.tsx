import { useState } from 'react';
import { trackProductEvent } from '../lib/analytics';
import { AppIcon } from './AppIcon';
import '../styles/page-share.css';

type ShareTarget = { view: 'procedures' } | { view: 'company'; key: string; year: number };

export function PageShareButton({ target }: { target: ShareTarget }) {
  const [result, setResult] = useState<{ url: string; copied: boolean }>();
  const params = new URLSearchParams({ view: target.view });
  if (target.view === 'company') {
    params.set('year', String(target.year));
    params.set('key', target.key);
  }
  const url = 'https://placd.xyz/share/card?' + params;
  const currentResult = result?.url === url ? result : undefined;
  const label = target.view === 'company' ? 'Share' : 'Copy procedures link';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult({ url, copied: true });
      trackProductEvent('share', { method: 'clipboard', content_type: target.view });
    } catch {
      setResult({ url, copied: false });
    }
  }

  return <div className="page-share">
    <button className="action-button" type="button" onClick={() => void copy()}>
      <AppIcon name={currentResult?.copied ? 'check' : 'share'} />{label}
    </button>
    <span role="status">{currentResult && (currentResult.copied ? 'Link copied' : 'Copy the link below')}</span>
    {currentResult && !currentResult.copied && <input aria-label="Share link" readOnly value={url} onFocus={event => event.target.select()} />}
  </div>;
}
