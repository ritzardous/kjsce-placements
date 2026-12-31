import { useEffect, useRef, useState } from 'react';
import { compressLogo } from '../lib/compress-logo';
import { CompanyLogo } from '../dashboard/CompanyIdentity';
import { AppIcon } from '../ui/AppIcon';

export function OpportunityLogo({ name, logo, logoKey, disabled, onChange }: {
  name: string; logo?: string; logoKey?: string; disabled: boolean; onChange: (logo: string) => void;
}) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function prepare(load: () => Promise<File>) {
    setBusy(true);
    setError('');
    try {
      const result = await compressLogo(await load());
      if (mounted.current) onChange(result);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not read the logo.'); }
    finally { setBusy(false); }
  }
  async function fetchImage() {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Enter an HTTPS image URL.');
    const response = await fetch(parsed, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) })
      .catch(() => { throw new Error('This image host may block browser downloads. Save the image and upload it here.'); });
    const mime = response.headers.get('content-type')?.split(';')[0] ?? '';
    const reader = response.body?.getReader();
    if (!response.ok || !reader || !['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
      await reader?.cancel();
      throw new Error('Use a direct PNG, JPEG or WebP image URL, or upload the image.');
    }
    const chunks: BlobPart[] = [];
    let length = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 2_000_000) {
        await reader.cancel();
        throw new Error('Choose an image under 2 MB.');
      }
      chunks.push(Uint8Array.from(part.value));
    }
    return new File(chunks, 'company-logo', { type: mime });
  }

  return <fieldset className="opportunity-admin-section">
    <legend>Company logo <small>Optional</small></legend>
    <div className="announcement-logo-preview">
      <CompanyLogo companyKey={logoKey || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')} name={name || 'Company'} communityLogo={logo} />
      {logo && <button type="button" disabled={disabled || busy} onClick={() => onChange('')}>Remove logo</button>}
    </div>
    <div className="opportunity-fields">
      <label>Upload an image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled || busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void prepare(async () => file);
      }} /></label>
      <label>Direct image URL<input type="url" value={url} placeholder="https://…" disabled={disabled || busy} onChange={event => setUrl(event.target.value)} /></label>
      <button type="button" disabled={!url.trim() || disabled || busy} onClick={() => void prepare(fetchImage)}><AppIcon name="link" /> {busy ? 'Preparing…' : 'Import logo'}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
