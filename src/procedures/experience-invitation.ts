import { canonicalCompanyKey } from '../../shared/company-identity';
export function experienceInvitation(hash:string) {
  if(hash.split('?')[0]!=='#procedures/contribute')return null;
  const params=new URLSearchParams(hash.split('?')[1]);
  if(params.has('draft'))return null;
  const key=canonicalCompanyKey(params.get('company')||'');
  if(!/^[a-zA-Z0-9-]{1,100}$/.test(key))return null;
  const name=(params.get('name')||'').trim().slice(0,100)||key.replaceAll('-',' ');
  return {key,name};
}
export function experienceInviteHref(company:{key:string;name:string}) {
  return '#procedures/contribute?'+new URLSearchParams({company:canonicalCompanyKey(company.key),name:company.name}).toString();
}
export function experienceInviteUrl(base:string,company:{key:string;name:string}) {
  const url=new URL(base);url.search='';url.hash=experienceInviteHref(company);return url.href;
}
export function experienceInviteMessage(company:{name:string}) {
  return `Hi! Could you share your ${company.name} interview experience on placd.xyz? It would really help others preparing for their interviews.`;
}
export function experienceInviteShareData(base:string,company:{key:string;name:string},mobile=false):ShareData {
  const title=`Share your ${company.name} experience`;
  const text=experienceInviteMessage(company);
  const url=experienceInviteUrl(base,company);
  // Desktop OS share sheets (notably Windows) drop `text` whenever `url` is supplied separately.
  return mobile ? {title,text,url} : {title,text:`${text}\n\n${url}`};
}
