import { useRef, useState } from 'react';
import { announcementSchema } from '../../shared/dataset';
import { CompanyLogo, hasBundledCompanyLogo } from '../dashboard/CompanyIdentity';

export async function compressLogo(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2_000_000) {
    throw new Error('Choose a PNG, JPEG or WebP image under 2 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot resize the logo.');
    for (const size of [128,96,64,48]) {
      const scale = Math.min(1, size / Math.max(bitmap.width,bitmap.height));
      canvas.width = Math.max(1,Math.round(bitmap.width*scale));
      canvas.height = Math.max(1,Math.round(bitmap.height*scale));
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const result = canvas.toDataURL('image/webp',0.75);
      if (result.startsWith('data:image/webp;base64,') && result.length <= 10947) return result;
    }
    throw new Error('The image could not be saved as a small WebP. Try a simpler image or a different browser.');
  } finally { bitmap.close(); }
}

export function announcementCompany(text:string) {
  try {
    const fence=String.fromCharCode(96).repeat(3);
    const clean=text.trim();
    const payload=clean.startsWith(fence)&&clean.endsWith(fence) ? clean.slice(3,-3).replace(/^json\s*/i,'') : clean;
    const result=announcementSchema.safeParse(JSON.parse(payload));
    return result.success ? result.data.company : undefined;
  } catch { return undefined; }
}

export function AnnouncementLogo({company,logo,inheritedLogo,setLogo,disabled}:{
  company:{name:string;normalized_name:string}|undefined;
  logo:string;
  inheritedLogo?:boolean;
  setLogo:(value:string)=>void;
  disabled:boolean;
}) {
  const [error,setError]=useState('');
  const revision=useRef(0);
  if(!company)return null;
  const existing=hasBundledCompanyLogo(company.normalized_name);
  return <fieldset className="announcement-logo">
    <legend>Company logo {existing?'':'(optional)'}</legend>
    {existing ? <div className="announcement-logo-preview">
      <CompanyLogo companyKey={company.normalized_name} name={company.name}/> <span>Using the existing logo for {company.name}</span>
    </div> : <>
      <label>Upload logo<input key={company.normalized_name} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={async event=>{
        const current=++revision.current;
        const input=event.currentTarget, file=input.files?.[0];
        setLogo('');setError('');
        if(!file)return;
        try {const image=await compressLogo(file);if(current===revision.current&&input.isConnected)setLogo(image);}
        catch(cause){if(current===revision.current)setError(cause instanceof Error?cause.message:'Could not read the image.');}
        finally{input.value='';}
      }}/></label>
      {logo && <div className="announcement-logo-preview"><img src={logo} width={48} height={48} alt={company.name+' logo preview'}/>{inheritedLogo?<span>Using the matched company’s logo</span>:<button type="button" disabled={disabled} onClick={()=>setLogo('')}>Remove logo</button>}</div>}
      {error && <p role="alert">{error}</p>}
    </>}
  </fieldset>;
}
