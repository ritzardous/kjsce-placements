import type {Firestore} from 'firebase-admin/firestore';
import {z} from 'zod';
import type {Actor} from './service.js';
import {canonicalCompanyKey} from '../../shared/company-identity.js';
import {datasetSchema} from '../../shared/dataset.js';
import {manifestSchema} from '../../shared/publication.js';
import {prepareUploadedPublication,stagePublication,verifyPublication} from '../../scripts/publication.js';
import {audit,parse,requireValue,writeAudit} from './admin-common.js';
import {validAnnouncementLogo} from './company-logo.js';
import {invalidateCompanyDiscovery} from './company-discovery.js';

export async function replaceCompanyLogo(db:Firestore,actor:Actor,input:unknown) {
  const {company,logo,scope}=parse(z.object({
    company:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/),
    logo:z.string().max(11000).refine(validAnnouncementLogo,'Choose a valid compressed WebP logo.'),
    scope:z.enum(['placements','experiences']).default('placements'),
  }).strict(),input);
  if(scope==='experiences'){
    const companyRef=db.doc('procedureCompanies/'+company);
    const posts=db.collection('procedurePosts').where('companyKey','==',company)
      .where('published','==',true).orderBy('publishedAt','desc').limit(101);
    const entry=audit(db,actor,'experience.company_logo',company,'Replace the logo on published company experiences');
    const result=await db.runTransaction(async tx=>{
      const catalog=(await tx.get(companyRef)).data();
      requireValue(catalog&&!catalog.aliasOf,'Choose an existing company from the experience directory.');
      const snapshot=await tx.get(posts);
      requireValue(!snapshot.empty,'This company has no published experiences to update.');
      requireValue(snapshot.size<=100,'This company has too many published experiences for a single logo update.');
      const changed=snapshot.docs.filter(post=>post.data().companyLogo!==logo);
      if(changed.length){
        for(const post of changed)tx.update(post.ref,{companyLogo:logo});
        writeAudit(tx,{...entry,data:{...entry.data,summary:{updated:changed.length}}});
      }
      return {experiences:snapshot.size};
    });
    invalidateCompanyDiscovery(db);
    return result;
  }
  const key=canonicalCompanyKey(company);
  const refs=[2025,2026,2027].map(year=>db.doc('batches/'+year));
  const manifests=await db.getAll(...refs);
  const sources=await Promise.all(manifests.map(async snapshot=>{
    const {year,activeVersion}=manifestSchema.parse(snapshot.data());
    const path='imports/'+year+'-'+activeVersion;
    const [source,records]=await Promise.all([db.doc(path).get(),db.collection(path+'/announcements').orderBy('__name__').limit(5001).get()]);
    const meta=source.data();
    requireValue(meta && records.size===meta.recordCount,'An active publication source is incomplete.');
    const dataset=datasetSchema.parse({metadata:meta.metadata,placements:records.docs.map(doc=>doc.data().record)});
    return {year,activeVersion,dataset};
  }));
  requireValue(sources.some(({dataset})=>dataset.placements.some(row=>canonicalCompanyKey(row.company.normalized_name)===key)),'Choose a company from the published placements.');
  const changes=sources.map(({year,activeVersion,dataset})=>{
    const previous=dataset.metadata.company_logo_overrides as Record<string,unknown>|undefined;
    if(previous?.[key]===logo)return {year,activeVersion,version:activeVersion,publication:null};
    dataset.metadata.company_logo_overrides={...previous,[key]:logo};
    const publication=prepareUploadedPublication(JSON.stringify(dataset),year);
    return {year,activeVersion,version:publication.version,publication};
  });
  if(changes.every(change=>!change.publication))return {years:changes.map(change=>change.year)};
  await Promise.all(changes.map(async ({publication})=>{
    if(!publication)return;
    await stagePublication(db,publication);
    await verifyPublication(db,publication,false);
  }));
  const entry=audit(db,actor,'publication.company_logo',key,'Replace the reviewed company logo',{
    batches:changes.map(({year,activeVersion,version})=>({year,before:activeVersion,after:version})),
  });
  await db.runTransaction(async tx=>{
    const current=await tx.getAll(...refs);
    requireValue(current.every((doc,index)=>doc.data()?.activeVersion===changes[index].activeVersion),'Placement data changed during the save. Retry with the current publications.');
    changes.forEach(({publication,version},index)=>{if(publication)tx.update(refs[index],{activeVersion:version,publishedAt:Date.now()});});
    writeAudit(tx,entry);
  });
  return {years:changes.map(change=>change.year),auditId:entry.ref.id};
}
