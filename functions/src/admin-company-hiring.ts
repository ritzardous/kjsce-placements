import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import type { Actor } from './service.js';
import { companyHiringSchema, readCompanyHiring, reorderCompanyHiringSchema, updateCompanyHiringSchema, type CompanyHiring } from '../../shared/company-hiring.js';
import { canonicalCompanyKey } from '../../shared/company-identity.js';
import { audit, parse, requireValue, writeAudit } from './admin-common.js';
import { HttpsError } from './service.js';
import { prepareDirectoryChange } from './company-directory.js';

function nextRateWindow(prior: DocumentData | undefined, now: number) {
  const recent = prior && now - prior.startedAt < 60000;
  if (recent && prior.count >= 30) throw new HttpsError('resource-exhausted', 'Please wait a minute before updating more companies.');
  return { startedAt: recent ? prior.startedAt : now, count: recent ? prior.count + 1 : 1 };
}

function readStoredHiring(key: string, stored: unknown) {
  requireValue(stored === undefined || companyHiringSchema.safeParse(stored).success, 'The stored hiring status needs maintainer review.');
  return readCompanyHiring(key, stored);
}

// Called only after adminApi's current-account and current-claim verification.
export async function setCompanyHiring(db: Firestore, actor: Actor, input: unknown) {
  const data = parse(updateCompanyHiringSchema, input);
  requireValue(canonicalCompanyKey(data.companyKey) === data.companyKey, 'Choose the canonical company record.');
  const ref = db.doc(`procedureCompanies/${data.companyKey}`);
  const limiter = db.doc(`adminLocks/company-hiring-${actor.uid}`);
  return db.runTransaction(async tx => {
    const [company, limit] = await Promise.all([tx.get(ref), tx.get(limiter)]);
    if (!company.exists) throw new HttpsError('not-found', 'Company not found. Reload the company directory.');
    const previous = readStoredHiring(data.companyKey, company.get('hiring'));
    requireValue(previous.version === data.expectedVersion, 'This company was updated elsewhere. Reload before saving.');
    if (previous.status === data.status && previous.year === data.year) return { hiring: previous, auditId: null };
    const now = Date.now(), rate = nextRateWindow(limit.data(), now);
    const hiring: CompanyHiring = { status: data.status, year: data.year, version: previous.version + 1, updatedAt: now };
    const publish = await prepareDirectoryChange(db,tx,[{key:data.companyKey,value:{...company.data(),hiring}}]);
    const entry = audit(db, actor, 'setCompanyHiring', ref.path, `Set Class of 2027 hiring status to ${data.status}`, { before: previous.status, after: data.status, year: data.year });
    tx.update(ref, { hiring });
    tx.set(limiter, rate);
    writeAudit(tx, entry);
    publish();
    return { hiring, auditId: entry.ref.id };
  });
}

export async function reorderCompanyHiring(db: Firestore, actor: Actor, input: unknown) {
  const data = parse(reorderCompanyHiringSchema, input);
  for (const item of data.order) {
    requireValue(canonicalCompanyKey(item.companyKey) === item.companyKey, 'Choose canonical company records.');
  }
  const refs = data.order.map(item => db.doc(`procedureCompanies/${item.companyKey}`));
  const limiter = db.doc(`adminLocks/company-hiring-${actor.uid}`);
  return db.runTransaction(async tx => {
    const [snapshots, limit] = await Promise.all([tx.getAll(...refs), tx.get(limiter)]);
    const now = Date.now(), rate = nextRateWindow(limit.data(), now);
    const updates: { key: string; ref: FirebaseFirestore.DocumentReference; value: Record<string, unknown>; hiring: CompanyHiring }[] = [];
    for (let index = 0; index < data.order.length; index++) {
      const item = data.order[index], snap = snapshots[index];
      if (!snap.exists) throw new HttpsError('not-found', 'Company not found. Reload the company directory.');
      const previous = readStoredHiring(item.companyKey, snap.get('hiring'));
      requireValue(previous.version === item.expectedVersion, 'This company was updated elsewhere. Reload before saving.');
      requireValue(previous.status === data.status && previous.year === data.year, 'A company status changed elsewhere. Reload before saving.');
      if (previous.priority === index) continue;
      const hiring: CompanyHiring = { status: data.status, year: data.year, version: previous.version + 1, priority: index, updatedAt: now };
      updates.push({ key: item.companyKey, ref: refs[index], value: { ...snap.data(), hiring }, hiring });
    }
    if (!updates.length) return { updated: [], auditId: null };
    const publish = await prepareDirectoryChange(db, tx, updates.map(({ key, value }) => ({ key, value })));
    const entry = audit(
      db,
      actor,
      'reorderCompanyHiring',
      'companyDirectory/current',
      `Updated Class of 2027 ${data.status} priority order`,
      { status: data.status, year: data.year, order: data.order.map(item => item.companyKey) },
    );
    for (const item of updates) tx.update(item.ref, { hiring: item.hiring });
    tx.set(limiter, rate);
    writeAudit(tx, entry);
    publish();
    return {
      updated: updates.map(item => ({ companyKey: item.key, hiring: item.hiring })),
      auditId: entry.ref.id,
    };
  });
}
