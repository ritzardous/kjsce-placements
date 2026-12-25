import {randomUUID} from 'node:crypto';
import type {Firestore,DocumentData} from 'firebase-admin/firestore';
import type {Auth,UserRecord} from 'firebase-admin/auth';
import {z} from 'zod';
import {type Actor} from './service.js';
import {isOwner} from './access.js';
import {id,reason,after,parse,requireValue,hash,audit} from './admin-common.js';
function safeUser(user:UserRecord) {
  const google = user.providerData.find(provider => provider.providerId === 'google.com');
  return {
    uid: user.uid, name: user.displayName || google?.displayName || '', email: user.email || google?.email || '',
    role: String(user.customClaims?.role || 'user'), disabled: user.disabled, verified: user.emailVerified,
    createdAt: user.metadata.creationTime, lastSignIn: user.metadata.lastSignInTime || null,
    lastTokenRefresh: user.metadata.lastRefreshTime ?? null,
  };
}

const day = 86400000;
function recencyBucket(checkedAt: number, timestamp?: string | null) {
  const since = (checkedAt - Date.parse(timestamp ?? '')) / day;
  return !Number.isFinite(since) || since < 0 ? 3 : since < 7 ? 0 : since < 30 ? 1 : 2;
}

export async function accountStats(auth: Auth) {
  const checkedAt = Date.now();
  // India has a fixed UTC+05:30 offset. Bucket by calendar day, not rolling 24 hours.
  const indiaDay = (time:number) => Math.floor((time + 330 * 60000) / day);
  const today = indiaDay(checkedAt);
  const daily = Array.from({length:7}, (_,i) => ({
    date: new Date((today-i)*day).toISOString().slice(0,10),
    joined:0, latestLogin:0, latestRefresh:0,
  }));
  function countDay(timestamp:string | null | undefined, metric:'joined'|'latestLogin'|'latestRefresh') {
    const time = Date.parse(timestamp ?? '');
    const row = daily[today-indiaDay(time)];
    if (row && time <= checkedAt) row[metric]++;
  }
  const weeks = Array<number>(8).fill(0);
  const signIns = [0, 0, 0, 0];
  const tokenRefreshes = [0, 0, 0, 0];
  let total = 0, disabled = 0, verified = 0, admins = 0, new30 = 0, previous30 = 0, verifiedNew30 = 0;
  let cursor: string | undefined;
  do {
    const page = await auth.listUsers(Math.min(1000, 5000-total), cursor);
    for (const user of page.users) {
      total++;
      if (user.disabled) disabled++;
      if (user.emailVerified) verified++;
      if (user.customClaims?.role === 'admin') admins++;
      countDay(user.metadata.creationTime, 'joined');
      countDay(user.metadata.lastSignInTime, 'latestLogin');
      countDay(user.metadata.lastRefreshTime, 'latestRefresh');
      const age = (checkedAt - Date.parse(user.metadata.creationTime)) / day;
      if (age >= 0 && age < 56) weeks[7-Math.floor(age/7)]++;
      if (age >= 0 && age < 30) {
        new30++;
        if (user.emailVerified) verifiedNew30++;
      }
      if (age >= 30 && age < 60) previous30++;
      signIns[recencyBucket(checkedAt, user.metadata.lastSignInTime)]++;
      tokenRefreshes[recencyBucket(checkedAt, user.metadata.lastRefreshTime)]++;
    }
    cursor = page.pageToken;
  } while (cursor && total < 5000);
  return { total, disabled, verified, admins, new30, previous30, verifiedNew30, weeks, daily, signIns, tokenRefreshes, checkedAt, limited: Boolean(cursor) };
}

const normalizeSearch = (value?: string) => (value ?? '').normalize('NFKC').toLowerCase();
const userSortSchema = z.enum(['directory', 'sign-in', 'refresh']).default('directory');
type UserSort = z.infer<typeof userSortSchema>;
function sortUsers(users: UserRecord[], sort: UserSort) {
  if (sort === 'directory') return users;
  const field = sort === 'refresh' ? 'lastRefreshTime' : 'lastSignInTime';
  const time = (user: UserRecord) => {
    const value = Date.parse(user.metadata?.[field] ?? '');
    return Number.isFinite(value) ? value : 0;
  };
  return [...users].sort((a, b) => time(b) - time(a) || a.uid.localeCompare(b.uid));
}
export async function userList(auth:Auth,input:unknown) {
  const {search,cursor,sort} = parse(z.object({search:z.string().trim().max(254).default(''),cursor:after,sort:userSortSchema}).strict(),input);
  const exactEmail = z.email().safeParse(search).success;
  if (search && !cursor && (exactEmail || search.length <= 128)) {
    try {
      const user = exactEmail ? await auth.getUserByEmail(search) : await auth.getUser(search);
      return {rows:[safeUser(user)],cursor:null,scanned:1};
    } catch (error) {
      if ((error as {code?:string}).code !== 'auth/user-not-found') throw error;
    }
  }
  if (!search && sort !== 'directory') {
    let offset = 0;
    if (cursor) {
      const match = /^offset:(\d+)$/.exec(cursor);
      requireValue(match, 'Invalid page cursor. Start from the first page.');
      offset = Number(match[1]);
    }
    const all: UserRecord[] = [];
    let pageToken: string | undefined;
    do {
      const page = await auth.listUsers(Math.min(1000, 5000 - all.length), pageToken);
      all.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken && all.length < 5000);
    const sorted = sortUsers(all, sort);
    return {
      rows: sorted.slice(offset, offset + 50).map(safeUser),
      cursor: offset + 50 < sorted.length ? `offset:${offset + 50}` : null,
      scanned: all.length,
      ...(pageToken ? { limited: true } : {}),
    };
  }
  const result = await auth.listUsers(search ? 1000 : 50, cursor);
  const query = normalizeSearch(search);
  const matched = result.users.filter(user => !query || [
    user.displayName, user.email, user.uid,
    ...user.providerData.filter(provider => provider.providerId === 'google.com')
      .flatMap(provider => [provider.displayName, provider.email]),
  ].some(value => normalizeSearch(value).includes(query)));
  return {rows:sortUsers(matched, sort).map(safeUser),cursor:result.pageToken ?? null,scanned:result.users.length};
}
export async function userDetail(db:Firestore,auth:Auth,actor:Actor,input:unknown) {
  const {uid}=parse(z.object({uid:id}).strict(),input);const [user,access,contributions,reports]=await Promise.all([auth.getUser(uid),db.doc(`accountAccess/${uid}`).get(),db.collection('procedureSubmissions').where('ownerUid','==',uid).count().get(),db.collection('procedureReports').where('reporterUid','==',uid).count().get()]);
  return {...safeUser(user),canAssignRoles:isOwner(actor.uid),accessVersion:access.data()?.version||0,suspended:!!access.data()?.suspended,contributions:contributions.data().count,reports:reports.data().count};
}
export async function changeUser(db:Firestore,auth:Auth,actor:Actor,input:unknown) {
  const data=parse(z.object({uid:id,operation:z.enum(['suspend','restore','revoke','role']),role:z.enum(['user','admin']).optional(),reason,expectedVersion:z.number().int().nonnegative(),requestId:id}).strict(),input);
  requireValue(data.uid!==actor.uid,'Use another authorised administrator to change your own access.');
  if(data.operation==='role')requireValue(isOwner(actor.uid),'Only a configured application owner can assign roles.');
  if(data.operation==='role')requireValue(data.role,'Choose the new role.');
  const operation=db.doc(`adminUserActions/${data.requestId}`),lock=db.doc('adminLocks/user-access'),token=randomUUID();
  const prior=await operation.get();if(prior.exists){requireValue(prior.data()!.actorUid===actor.uid&&prior.data()!.inputHash===hash(JSON.stringify(data)),'Request ID already used.');if(prior.data()!.status==='succeeded')return {auditId:prior.data()!.auditId};}
  await db.runTransaction(async tx=>{const found=await tx.get(lock);requireValue(!found.exists||found.data()!.until<Date.now(),'Another access change is running. Retry shortly.');tx.set(lock,{token,until:Date.now()+120000});});
  let entry:ReturnType<typeof audit>|undefined;
  try {
    const account=await auth.getUser(data.uid),access=await db.doc(`accountAccess/${data.uid}`).get();
    requireValue((access.data()?.version||0)===data.expectedVersion,'Account access changed. Reload the user before acting.');
    const targetAdmin=account.customClaims?.role==='admin';
    if(targetAdmin)requireValue(isOwner(actor.uid),'Only an application owner can change another administrator.');
    if(targetAdmin&&(data.operation==='suspend'||data.operation==='role'&&data.role!=='admin')) {
      let cursor:string|undefined,others=0,scanned=0;
      do {const users=await auth.listUsers(1000,cursor);scanned+=users.users.length;others+=users.users.filter(user=>user.uid!==data.uid&&!user.disabled&&user.customClaims?.role==='admin').length;cursor=users.pageToken;requireValue(scanned<10000||!cursor,'Admin inventory is too large to verify safely. Use the owner maintenance process.');}while(cursor&&!others);
      requireValue(others>0,'The last active administrator cannot be removed.');
    }
    if(data.operation==='role'&&data.role==='admin')requireValue(account.emailVerified&&!account.disabled&&!access.data()?.suspended&&account.providerData.some(provider=>provider.providerId==='google.com'),'An administrator must be an active, verified Google user.');
    entry=audit(db,actor,`user.${data.operation}`,data.uid,data.reason,{before:{role:String(account.customClaims?.role||'user'),suspended:account.disabled||!!access.data()?.suspended},after:{role:data.operation==='role'?data.role:String(account.customClaims?.role||'user'),suspended:data.operation==='suspend'?true:data.operation==='restore'?false:account.disabled}},'started');
    await entry.ref.create(entry.data);
    const policy:DocumentData={version:data.expectedVersion+1,updatedAt:Date.now()};
    if(data.operation==='suspend')policy.suspended=true;
    if(data.operation==='restore')policy.suspended=false;
    if(data.operation!=='restore')policy.revokedBefore=Math.floor(Date.now()/1000)+1;
    // Block old sessions before Auth writes; a partial failure remains blocked and audited.
    if(data.operation!=='restore')await db.doc(`accountAccess/${data.uid}`).set(policy,{merge:true});
    if(data.operation==='suspend'||data.operation==='restore')await auth.updateUser(data.uid,{disabled:data.operation==='suspend'});
    if(data.operation==='role'){const claims={...account.customClaims};if(data.role==='admin')claims.role='admin';else delete claims.role;await auth.setCustomUserClaims(data.uid,claims);}
    if(data.operation!=='restore')await auth.revokeRefreshTokens(data.uid);else await db.doc(`accountAccess/${data.uid}`).set(policy,{merge:true});
    await db.runTransaction(async tx=>{tx.update(entry!.ref,{status:'succeeded',completedAt:Date.now()});tx.set(operation,{actorUid:actor.uid,inputHash:hash(JSON.stringify(data)),status:'succeeded',auditId:entry!.ref.id});});
    return {auditId:entry.ref.id};
  } catch(error){if(entry)await entry.ref.update({status:'failed',completedAt:Date.now(),message:'Access change did not finish. Reload the account and review its current state.'});throw error;}
  finally {await db.runTransaction(async tx=>{const found=await tx.get(lock);if(found.data()?.token===token)tx.delete(lock);});}
}
