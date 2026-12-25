import test from 'node:test';
import assert from 'node:assert/strict';
import {accountStats, userList} from '../../functions/src/admin-users.js';

type Auth = Parameters<typeof accountStats>[0];
const ago = (days:number) => new Date(Date.now()-days*86400000).toISOString();

test('account insights combine pages and separate unknown sign-ins', async () => {
  const auth = {listUsers:async (_size:number, cursor?:string) => cursor
    ? {users:[{disabled:true, metadata:{creationTime:ago(40)}}]}
    : {users:[{emailVerified:true,customClaims:{role:'admin'},metadata:{creationTime:ago(2),lastSignInTime:ago(1),lastRefreshTime:ago(0.5)}}],pageToken:'next'}};
  const stats = await accountStats(auth as unknown as Auth);
  assert.deepEqual([stats.total,stats.new30,stats.previous30,stats.admins,stats.verified,stats.disabled],[2,1,1,1,1,1]);
  assert.equal(stats.verifiedNew30,1);
  assert.deepEqual(stats.signIns,[1,0,0,1]);
  assert.deepEqual(stats.tokenRefreshes,[1,0,0,1]);
  assert.deepEqual(stats.weeks,[0,0,1,0,0,0,0,1]);
  assert.equal(stats.limited,false);
});

test('daily activity splits midnight IST and ignores missing or future activity', async t => {
  t.mock.method(Date,'now',()=>Date.parse('2026-12-25T19:00:00Z'));
  const auth = {listUsers:async()=>({users:[
    {metadata:{creationTime:'2026-12-25T18:29:59Z',lastSignInTime:'2026-12-25T18:30:00Z',lastRefreshTime:'2026-12-25T19:01:00Z'}},
    {metadata:{creationTime:'2026-12-19T18:29:59Z',lastRefreshTime:'2026-12-19T18:30:00Z'}},
  ]})};
  const {daily} = await accountStats(auth as unknown as Auth);
  assert.equal(daily.length,7);
  assert.deepEqual(daily[0],{date:'2026-12-26',joined:0,latestLogin:1,latestRefresh:0});
  assert.equal(daily[1].joined,1);
  assert.deepEqual(daily[6],{date:'2026-12-20',joined:0,latestLogin:0,latestRefresh:1});
});

test('partial account search checks beyond the first 50 and resumes from the next Auth page', async () => {
  const notFound = () => { throw Object.assign(new Error('Not found'), {code:'auth/user-not-found'}); };
  const placeholder = {uid:'unrelated', providerData:[], metadata:{}};
  const result = {
    uid:'target', email:'personal@example.test', providerData:[{providerId:'google.com',email:'student@college.example'}],
    metadata:{lastRefreshTime:ago(1)},
  };
  const auth = {
    getUser: notFound,
    getUserByEmail: notFound,
    listUsers: async (size: number, cursor?: string) => {
      assert.equal(size,1000);
      return cursor ? {users:[{...result,uid:'later'}]} :
        {users:[...Array(60).fill(placeholder),result],pageToken:'next'};
    },
  } as unknown as Auth;
  const partial = await userList(auth,{search:'STUDENT@COLLEGE'});
  assert.deepEqual(partial.rows.map(row=>row.uid),['target']);
  assert.equal(partial.scanned,61);
  assert.equal(partial.cursor,'next');
  const linked = await userList(auth,{search:'student@college.example'});
  assert.equal(linked.rows[0]?.lastTokenRefresh,result.metadata.lastRefreshTime);
  assert.deepEqual((await userList(auth,{search:'student@college.example',cursor:'next'})).rows.map(row=>row.uid),['later']);
  assert.equal((await userList(auth,{search:'student@college.example',cursor:'next'})).cursor,null);
});

test('account insights flag a partial directory', async () => {
  const auth = {listUsers:async (size:number) => ({users:Array(size).fill({metadata:{}}),pageToken:'more'})};
  const stats = await accountStats(auth as unknown as Auth);
  assert.equal(stats.total,5000);
  assert.equal(stats.limited,true);
});

test('most recent sign-in and refresh sorting spans all Auth pages before paginating 50 per page', async () => {
  const page1 = Array.from({ length: 50 }, (_, index) => ({
    uid: `p1-${String(index).padStart(2, '0')}`,
    providerData: [],
    metadata: {
      lastSignInTime: index === 0 ? ago(0.2) : ago(10 + index),
      lastRefreshTime: ago(20 + index),
    },
  }));
  const page2 = [
    { uid: 'p2-newest', providerData: [], metadata: { lastSignInTime: ago(0.05), lastRefreshTime: ago(0.01) } },
    { uid: 'p2-second', providerData: [], metadata: { lastSignInTime: ago(0.1), lastRefreshTime: ago(30) } },
    { uid: 'p2-older', providerData: [], metadata: { lastSignInTime: ago(5), lastRefreshTime: ago(0.02) } },
  ];
  const auth = {
    listUsers: async (size: number, cursor?: string) => {
      assert.equal(size, 1000);
      return cursor ? { users: page2 } : { users: page1, pageToken: 'next' };
    },
  } as unknown as Auth;
  const first = await userList(auth, { sort: 'sign-in' });
  assert.equal(first.rows.length, 50);
  assert.deepEqual(first.rows.slice(0, 4).map(row => row.uid), ['p2-newest', 'p2-second', 'p1-00', 'p2-older']);
  assert.equal(first.cursor, 'offset:50');
  const second = await userList(auth, { sort: 'sign-in', cursor: first.cursor! });
  assert.equal(second.rows.length, 3);
  assert.equal(second.cursor, null);
  assert.ok(Date.parse(first.rows.at(-1)!.lastSignIn!) >= Date.parse(second.rows[0].lastSignIn!));
  const refreshed = await userList(auth, { sort: 'refresh' });
  assert.deepEqual(refreshed.rows.slice(0, 2).map(row => row.uid), ['p2-newest', 'p2-older']);
});
