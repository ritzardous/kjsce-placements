import type { User } from 'firebase/auth';
import { callProcedure } from '../procedures/procedures-api';
import { readStoredJson, syncMarkerKey, writeStoredJson } from './persistent-cache';

const sessions = new Map<string, Promise<unknown>>();
export function syncGoogleProfile(user: User) {
  const stamp = user.metadata.lastSignInTime || 'verified';
  const key = `${user.uid}:${stamp}`;
  const existing = sessions.get(key);
  if (existing) return existing;
  if (readStoredJson<string>(syncMarkerKey(user.uid)) === stamp) {
    const cached = Promise.resolve({ synced: true, cached: true });
    sessions.set(key, cached);
    return cached;
  }
  const request = callProcedure('procedureCommunity', { action: 'syncAccount', payload: {} }).then(result => {
    writeStoredJson(syncMarkerKey(user.uid), stamp);
    return result;
  });
  sessions.set(key, request);
  while (sessions.size > 10) sessions.delete(sessions.keys().next().value!);
  void request.catch(() => { if (sessions.get(key) === request) sessions.delete(key); });
  return request;
}
