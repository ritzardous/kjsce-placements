import test from 'node:test';
import assert from 'node:assert/strict';
import {accountStats} from '../../functions/src/admin-users.js';

type Auth = Parameters<typeof accountStats>[0];
const ago = (days:number) => new Date(Date.now()-days*86400000).toISOString();

test('account insights combine pages and separate unknown sign-ins', async () => {
  const auth = {listUsers:async (_size:number, cursor?:string) => cursor
    ? {users:[{disabled:true, metadata:{creationTime:ago(40)}}]}
    : {users:[{emailVerified:true,customClaims:{role:'admin'},metadata:{creationTime:ago(2),lastSignInTime:ago(1)}}],pageToken:'next'}};
  const stats = await accountStats(auth as unknown as Auth);
  assert.deepEqual([stats.total,stats.new30,stats.previous30,stats.admins,stats.verified,stats.disabled],[2,1,1,1,1,1]);
  assert.deepEqual(stats.signIns,[1,0,0,1]);
  assert.deepEqual(stats.weeks,[0,0,1,0,0,0,0,1]);
  assert.equal(stats.limited,false);
});

test('account insights flag a partial directory', async () => {
  const auth = {listUsers:async (size:number) => ({users:Array(size).fill({metadata:{}}),pageToken:'more'})};
  const stats = await accountStats(auth as unknown as Auth);
  assert.equal(stats.total,5000);
  assert.equal(stats.limited,true);
});
