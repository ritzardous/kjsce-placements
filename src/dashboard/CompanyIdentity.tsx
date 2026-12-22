import { createContext, useContext, useState } from 'react';
import brands from '../data/company-logos.json';

// Explicit aliases only: do not guess a parent brand for an unrelated company.
type Brand = { file: string; background?: string };
const logos = new Map<string, Brand>(brands.flatMap(brand => brand.aliases.map(alias => [alias, brand] as const)));
import { canonicalCompanyKey } from '../../shared/company-identity';

const normalize = (key: string) => key.replaceAll('_', '-');
export const hasBundledCompanyLogo = (key: string) => logos.has(normalize(key)) || logos.has(canonicalCompanyKey(key));
export const PublicationLogoOverrides = createContext<unknown>(null);
export const PublicationLogos = createContext<unknown>(null);

export function CompanyLogo({ companyKey, name, profileLogoPath, communityLogo, size = 'regular' }: { companyKey: string; name: string; profileLogoPath?: string; communityLogo?: string; size?: 'regular' | 'small' | 'large' }) {
  const brand = logos.get(normalize(companyKey));
  const uploaded = useContext(PublicationLogos);
  const key = canonicalCompanyKey(companyKey);
  const value = uploaded && typeof uploaded === 'object' && Object.hasOwn(uploaded,key)
    ? (uploaded as Record<string,unknown>)[key] : undefined;
  const overrides = useContext(PublicationLogoOverrides);
  const override = overrides && typeof overrides==='object' && Object.hasOwn(overrides,key)
    ? (overrides as Record<string,unknown>)[key] : undefined;
  const replacement = typeof override==='string' && override.length<=11000 && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(override) ? override : undefined;
  const reviewed = typeof communityLogo==='string' && communityLogo.length<=11000 && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(communityLogo) ? communityLogo : undefined;
  const source = replacement ?? reviewed ?? profileLogoPath ?? brand?.file ?? logos.get(key)?.file ??
    (typeof value === 'string' && value.length <= 11000 && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}/.test(value) ? value : undefined);
  const [failedSource, setFailedSource] = useState<string>();
  const initials = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const showImage = source && failedSource !== source;
  return <span className={`company-logo company-logo--${size}`} style={showImage && source === brand?.file && brand?.background ? { background: brand.background } : undefined} aria-hidden="true">
    {showImage
      ? <img src={source} alt="" width="32" height="32" loading={size === 'large' ? 'eager' : 'lazy'} decoding="async" onError={() => setFailedSource(source)} />
      : <span className="company-logo-initials">{initials || '?'}</span>}
  </span>;
}

export function CompanyIdentity({ companyKey, name, profileLogoPath, communityLogo, size = 'regular' }: { companyKey: string; name: string; profileLogoPath?: string; communityLogo?: string; size?: 'regular' | 'small' }) {
  return <span className="company-identity"><CompanyLogo companyKey={companyKey} name={name} profileLogoPath={profileLogoPath} communityLogo={communityLogo} size={size} /><span className="company-identity-name">{name}</span></span>;
}
