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
  assert.deepEqual(stats.signIns,[1,0,0,1]);
  assert.deepEqual(stats.tokenRefreshes,[1,0,0,1]);
  assert.deepEqual(stats.weeks,[0,0,1,0,0,0,0,1]);
  assert.equal(stats.limited,false);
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
