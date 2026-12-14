import {randomUUID} from 'node:crypto';
import type {Firestore,DocumentData} from 'firebase-admin/firestore';
import {announcementSchema} from '../../shared/dataset.js';
import {z} from 'zod';
import {HttpsError,type Actor} from './service.js';
import {canonicalCompanyKey} from '../../shared/company-identity.js';
import {chunkId,parseDashboard,versionSchema} from '../../shared/publication.js';
import {prepareUploadedPublication,stagePublication,verifyPublication,sha256,type Publication} from '../../scripts/publication.js';
import {id,reason,year,after,parse,requireValue,hash,audit,writeAudit,jobView} from './admin-common.js';
import {qualityStep,repairStep,recoverStep,repairPreview} from './admin-quality.js';
export async function readDashboard(db:Firestore,year:number,version:string) {
  const path=`batches/${year}/versions/${version}`,manifest=versionSchema.parse((await db.doc(path).get()).data());
  const rows=await db.getAll(...Array.from({length:manifest.chunkCount},(_,index)=>db.doc(`${path}/views/${chunkId(index)}`)));
  const payload=rows.map(row=>row.data()?.payload||'').join('');requireValue(sha256(payload)===manifest.payloadHash,'Published version failed integrity checks.');
  const dashboard=parseDashboard(JSON.parse(payload));requireValue(dashboard.statistics.batch.year===year,'The publication belongs to another year.');return dashboard;
}
export function validAnnouncementLogo(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 11000 || !/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const image = Buffer.from(value.slice('data:image/webp;base64,'.length), 'base64');
  if (image.length < 30 || image.length > 8192 || image.toString('ascii',0,4) !== 'RIFF' ||
    image.readUInt32LE(4) !== image.length-8 || image.toString('ascii',8,12) !== 'WEBP') return false;
  const format=image.toString('ascii',12,16);
  if (format==='VP8 ' && image.readUIntLE(23,3)===0x2a019d) {
    return (image.readUInt16LE(26)&0x3fff)<=128 && (image.readUInt16LE(28)&0x3fff)<=128;
  }
  if (format==='VP8L' && image[20]===0x2f) {
    const dimensions=image.readUInt32LE(21);
    return (dimensions&0x3fff)<128 && ((dimensions>>>14)&0x3fff)<128;
  }
  if (format==='VP8X' && !(image[20]&2)) return image.readUIntLE(24,3)<128 && image.readUIntLE(27,3)<128;
  return false;
}

async function loadImport(db:Firestore,jobId:string,data:DocumentData):Promise<Publication> {
  const chunks=await db.collection(`adminJobs/${jobId}/uploads`).orderBy('__name__').limit(101).get();requireValue(chunks.size===data.chunkCount,'Upload incomplete. Resume the upload before validation.');
  const raw=chunks.docs.map(doc=>doc.data().text).join('');requireValue(Buffer.byteLength(raw)<=5_000_000,'Upload exceeds 5 MB.');
  try {
    if (!data.appendAnnouncement && !data.importLinkedIn) return prepareUploadedPublication(raw,data.year);
    const path = 'imports/' + data.year + '-' + data.previousVersion;
    const [source, records] = await Promise.all([
      db.doc(path).get(),
      db.collection(path + '/announcements').orderBy('__name__').limit(5001).get(),
    ]);
    const metadata = source.data();
    if (!metadata || records.size !== metadata.recordCount) throw new Error('The active publication source is incomplete.');
    const placements = records.docs.map(doc => announcementSchema.parse(doc.data().record));
    if (data.importLinkedIn) {
      const links = z.array(z.object({
        roll: z.string().regex(/^\d{5,20}$/),
        url: z.string().regex(/^https:\/\/www\.linkedin\.com\/in\/[A-Za-z0-9-]{1,120}\/$/),
      }).strict()).min(1).max(250).parse(JSON.parse(raw));
      const candidates = new Set(placements.flatMap(record=>record.candidates.map(candidate=>candidate.roll_number)));
      if (new Set(links.map(link=>link.roll)).size !== links.length) throw new Error('Use one row per roll number.');
      const missingRows = links.flatMap((link,index)=>candidates.has(link.roll)?[]:[index+1]);
      if (missingRows.length) throw new Error('Roll numbers on these rows are absent from the selected batch: '+missingRows.join(', ')+'.');
      if (new Set(links.map(link=>link.url.toLowerCase())).size !== links.length) throw new Error('A LinkedIn profile URL appears more than once. Check the matching rows.');
      if (links.every(link=>metadata.metadata.candidate_linkedin?.[link.roll]===link.url)) throw new Error('All submitted profiles already match the published links.');
      const metadataWithLinks = {...metadata.metadata, candidate_linkedin:{
        ...metadata.metadata.candidate_linkedin, ...Object.fromEntries(links.map(link=>[link.roll,link.url])),
      }};
      return prepareUploadedPublication(JSON.stringify({metadata:metadataWithLinks,placements}),data.year);
    }
    const {uploadedLogo, ...input} = announcementSchema.parse(JSON.parse(raw));
    const record = input;
    if (uploadedLogo !== undefined && !validAnnouncementLogo(uploadedLogo)) {
      throw new Error('Upload a compressed WebP logo using the announcement form.');
    }
    const rolls = new Set(record.candidates.map(candidate => candidate.roll_number));
    if (!record.company.name.trim() || !rolls.size || rolls.size !== record.candidates.length || rolls.size !== record.hiring.students_hired) {
      throw new Error('Check the company, unique candidate roll numbers and selection count.');
    }
    const matching = placements.filter(existing => canonicalCompanyKey(existing.company.normalized_name) === canonicalCompanyKey(record.company.normalized_name));
    if (matching.some(existing => existing.result.declared_date === record.result.declared_date && existing.candidates.some(candidate => rolls.has(candidate.roll_number)))) {
      throw new Error('This announcement overlaps an existing result for the same company and date.');
    }
    if (matching.length) record.company.normalized_name = matching[0].company.normalized_name;
    const companyKey = canonicalCompanyKey(record.company.normalized_name);
    const companyLogos = metadata.metadata.company_logos ?? {};
    if (uploadedLogo && !Object.hasOwn(companyLogos,companyKey)) {
      if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(companyKey)) throw new Error('The company key is invalid for a logo.');
      companyLogos[companyKey] = uploadedLogo;
    }
    return prepareUploadedPublication(JSON.stringify({metadata:{...metadata.metadata,company_logos:companyLogos,source_updated_at:new Date(data.createdAt).toISOString()}, placements:[...placements,record]}),data.year);
  }catch(error){const detail=error instanceof z.ZodError?error.issues.slice(0,5).map(issue=>`${issue.path.join('.')}: ${issue.message}`).join('; '):error instanceof Error?error.message:'Invalid dataset';throw new HttpsError('invalid-argument',`Dataset validation failed: ${detail.slice(0,1200)}`);}
}
export async function createJob(db:Firestore,actor:Actor,input:unknown) {
  const data=parse(z.object({type:z.enum(['quality','import','repair','recover']),requestId:id,reason,year:year.optional(),sourceName:z.string().trim().min(1).max(120).optional(),appendAnnouncement:z.literal(true).optional(),importLinkedIn:z.literal(true).optional(),chunkCount:z.number().int().min(1).max(100).optional(),company:id.optional(),repairId:id.optional()}).strict(),input);
  if(data.type==='import')requireValue(data.year&&data.chunkCount&&data.sourceName,'Choose a batch and source file.');
  if(data.type==='repair')requireValue(data.company&&canonicalCompanyKey(data.company)!==data.company,'Only reviewed aliases can be repaired automatically.');
  if(data.type==='recover')requireValue(data.repairId,'Choose the repair to recover.');
  const preview=data.type==='repair'?await repairPreview(db,data.company!):null;
  const ref=db.doc(`adminJobs/${data.requestId}`),digest=hash(JSON.stringify(data));
  return db.runTransaction(async tx=>{const existing=await tx.get(ref);if(existing.exists){requireValue(existing.data()!.inputHash===digest&&existing.data()!.createdBy===actor.uid,'Job ID is already used.');return {id:ref.id};}
    let previousVersion:string|null=null;
    if(data.type==='import'){const active=await tx.get(db.doc(`batches/${data.year}`));previousVersion=active.data()?.activeVersion||null;}
    if(data.appendAnnouncement||data.importLinkedIn)requireValue(data.type==='import'&&previousVersion,'Choose a batch with an active publication.');
    const entry=audit(db,actor,`job.${data.type}.created`,ref.id,data.reason);
    tx.create(ref,{...data,inputHash:digest,createdBy:actor.uid,createdAt:Date.now(),updatedAt:Date.now(),state:data.type==='import'?'uploading':'queued',progress:0,total:0,phase:0,cursor:null,previousVersion,preview,leaseUntil:0,auditId:entry.ref.id});writeAudit(tx,entry);return {id:ref.id,auditId:entry.ref.id};});
}
export async function uploadChunk(db:Firestore,input:unknown) {
  const data=parse(z.object({id,index:z.number().int().min(0).max(99),text:z.string().max(50000)}).strict(),input);requireValue(Buffer.byteLength(data.text)<=50000,'Upload chunk too large.');
  await db.runTransaction(async tx=>{const job=await tx.get(db.doc(`adminJobs/${data.id}`));requireValue(['uploading','invalid'].includes(job.data()?.state)&&data.index<job.data()!.chunkCount,'This import is not accepting uploads.');const ref=db.doc(`adminJobs/${data.id}/uploads/${String(data.index).padStart(3,'0')}`),old=await tx.get(ref);requireValue(!old.exists||old.data()!.text===data.text,'Uploaded chunk differs; start a new import.');if(!old.exists)tx.create(ref,{text:data.text});});return {saved:true};
}
export async function validateImport(db:Firestore,actor:Actor,input:unknown) {
  const {id:jobId}=parse(z.object({id}).strict(),input),ref=db.doc(`adminJobs/${jobId}`),snapshot=await ref.get(),data=snapshot.data();requireValue(data?.type==='import','Import not found.');if(data.state!=='uploading'&&data.state!=='invalid')return {id:jobId};
  try {
  const publication=await loadImport(db,jobId,data);const active=data.previousVersion?await readDashboard(db,data.year,data.previousVersion):null;
  const added = data.appendAnnouncement ? publication.dataset.placements.at(-1) : undefined;
  const announcement = added && {company:added.company.name,date:added.result.declared_date,ctc:added.compensation.ctc_text,selections:added.hiring.students_hired,cumulative:added.hiring.placement_count};
  const updatedLinks = publication.dataset.metadata.candidate_linkedin as Record<string,string> | undefined;
  const previousLinks = active?.metadata.candidate_linkedin as Record<string,string> | undefined;
  const candidates = new Map(publication.dashboard.statistics.candidates.map(candidate=>[candidate.roll,candidate.name]));
  const profileLinks = data.importLinkedIn ? Object.entries(updatedLinks ?? {})
    .filter(([roll,url])=>previousLinks?.[roll]!==url)
    .map(([roll,url])=>({roll,url,name:candidates.get(roll)??''})) : undefined;
  const preview={...(profileLinks!==undefined?{profileLinks}:{}),...(announcement?{announcement}:{}),before:active?.statistics.summary||null,after:publication.dashboard.statistics.summary,announcements:publication.dataset.placements.length,sourceHash:publication.sourceHash};
  const entry=audit(db,actor,'import.validated',jobId,data.reason,{version:publication.version});
  await db.runTransaction(async tx=>{const latest=await tx.get(ref);requireValue(['uploading','invalid'].includes(latest.data()?.state),'Import validation already completed.');tx.update(ref,{state:'queued',message:'',preview,version:publication.version,lastAuditId:entry.ref.id,updatedAt:Date.now()});writeAudit(tx,entry);});return {id:jobId,preview,auditId:entry.ref.id};
  }catch(error){await db.runTransaction(async tx=>{const current=await tx.get(ref);if(['uploading','invalid'].includes(current.data()?.state)){const entry=audit(db,actor,'import.validation_failed',jobId,data.reason,{},'failed');tx.update(ref,{lastAuditId:entry.ref.id,state:'invalid',message:error instanceof HttpsError?error.message:'Validation could not finish. Retry or start a new source import.',updatedAt:Date.now()});writeAudit(tx,entry);}});throw error;}
}
export async function runJob(db:Firestore,actor:Actor,input:unknown) {
  const {id:jobId}=parse(z.object({id}).strict(),input),ref=db.doc(`adminJobs/${jobId}`),lease=randomUUID();
  const data=await db.runTransaction(async tx=>{const doc=await tx.get(ref),data=doc.data();requireValue(data,'Job not found.');if(['completed','ready','published','rolled_back'].includes(data.state))return null;requireValue(['queued','failed','running'].includes(data.state),'Finish uploading and validate first.');requireValue(!data.leaseUntil||data.leaseUntil<Date.now(),'This job is running. Retry after its lease expires.');tx.update(ref,{lease,leaseUntil:Date.now()+60000,state:'running',updatedAt:Date.now()});return data;});
  if(!data)return {id:jobId,done:true};
  try {
    let result:DocumentData;
    if(data.type==='import'){const publication=await loadImport(db,jobId,data);requireValue(publication.version===data.version,'Import contents changed.');result=await stagePublication(db,publication,data.progress||0,100);result.progress=result.offset;delete result.offset;if(result.done)await verifyPublication(db,publication,false);}
    else if(data.type==='quality')result=await qualityStep(db,jobId,data);
    else if(data.type==='repair')result=await repairStep(db,jobId,data);
    else result=await recoverStep(db,jobId,data);
    const {done,...progress}=result,state=done?(data.type==='import'?'ready':'completed'):'queued';
    const entry=audit(db,actor,done?`job.${data.type}.completed`:data.state==='failed'?`job.${data.type}.retried`:`job.${data.type}.progress`,jobId,data.reason,{progress:progress.progress||0});
    await db.runTransaction(async tx=>{const current=await tx.get(ref);requireValue(current.data()?.lease===lease,'Job lease changed. Reload the job.');tx.update(ref,{...progress,state,lastAuditId:entry.ref.id,leaseUntil:0,updatedAt:Date.now(),message:progress.message||''});writeAudit(tx,entry);});
    return {id:jobId,done:!!done,state,progress:progress.progress,auditId:entry.ref.id};
  }catch(error){await db.runTransaction(async tx=>{const current=await tx.get(ref);if(current.data()?.lease===lease){const entry=audit(db,actor,`job.${data.type}.failed`,jobId,data.reason,{},'failed');tx.update(ref,{lastAuditId:entry.ref.id,state:'failed',leaseUntil:0,updatedAt:Date.now(),message:error instanceof HttpsError?error.message:'Validation or job execution failed. Review the source and retry; staged data stays private.'});writeAudit(tx,entry);}});throw error;}
}
export async function publish(db:Firestore,actor:Actor,input:unknown,rollback=false) {
  const data=parse(z.object({id,reason}).strict(),input),ref=db.doc(`adminJobs/${data.id}`),job=(await ref.get()).data();requireValue(job?.type==='import','Import not found.');
  if(rollback){if(job.state==='rolled_back')return {auditId:job.rollbackAuditId};requireValue(job.state==='published'&&job.previousVersion,'No previous publication is available to restore.');await readDashboard(db,job.year,job.previousVersion);}
  else {if(job.state==='published')return {auditId:job.publishAuditId};requireValue(job.state==='ready','Validate and stage the import first.');const p=await loadImport(db,data.id,job);await verifyPublication(db,p,false);}
  const entry=audit(db,actor,rollback?'publication.rollback':'publication.publish',String(job.year),data.reason,{before:rollback?job.version:job.previousVersion,after:rollback?job.previousVersion:job.version});
  await db.runTransaction(async tx=>{const [manifest,latest]=await Promise.all([tx.get(db.doc(`batches/${job.year}`)),tx.get(ref)]);requireValue(latest.data()?.state===job.state,'Import changed. Reload before publishing.');requireValue((manifest.data()?.activeVersion||null)===(rollback?job.version:job.previousVersion),rollback?'A newer version is active. Open its publication job; this rollback is blocked.':'Another version was published. Stage a new import against the current version before replacing it.');
    tx.set(db.doc(`batches/${job.year}`),{year:job.year,activeVersion:rollback?job.previousVersion:job.version,publishedAt:Date.now()},{merge:true});
    tx.update(ref,{state:rollback?'rolled_back':'published',lastAuditId:entry.ref.id,updatedAt:Date.now(),[rollback?'rollbackAuditId':'publishAuditId']:entry.ref.id});writeAudit(tx,entry);
  });return {auditId:entry.ref.id};
}
export async function jobDetails(db:Firestore,input:unknown) {
  const data=parse(z.object({id,cursor:after}).strict(),input),job=await db.doc(`adminJobs/${data.id}`).get();requireValue(job.exists,'Job not found.');let query=db.collection(`adminJobs/${data.id}/issues`).orderBy('__name__').limit(51);if(data.cursor)query=query.startAfter(data.cursor);const page=await query.get(),rows=page.docs.slice(0,50);return {id:job.id,...jobView(job.data()!),issues:rows.map(doc=>({id:doc.id,...doc.data()})),cursor:page.size>50?rows.at(-1)!.id:null};
}
