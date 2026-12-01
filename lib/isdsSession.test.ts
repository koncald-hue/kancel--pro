import { describe, expect, it } from 'vitest';
import { reapExpired, IDLE_LIMIT_MS, MAX_SESSION_MS, dropSession, endAllSessions, getSession, hasSessions, putSession, touchSession } from './isdsSession';

describe('data box sessions', () => {
    it('keeps a session while it is used and expires it after idle time', () => {
        putSession('a', 'prod', 'cookie1', 1000);
        expect(getSession('a', 1000 + IDLE_LIMIT_MS - 1)?.value).toBe('cookie1');
        touchSession('a', 1000 + IDLE_LIMIT_MS - 1);
        expect(getSession('a', 1000 + IDLE_LIMIT_MS * 1.5)?.value).toBe('cookie1');
        expect(getSession('a', 1000 + IDLE_LIMIT_MS * 3)).toBeNull();
        expect(hasSessions()).toBe(false);
    });
    it('keeps a regularly used session but never longer than the absolute limit', () => {
        putSession('c', 'prod', 'c3', 0);
        for (let t = 10 * 60_000; t < MAX_SESSION_MS; t += 10 * 60_000) touchSession('c', t);
        expect(getSession('c', MAX_SESSION_MS - 1000)?.value).toBe('c3');
        expect(getSession('c', MAX_SESSION_MS + 1000)).toBeNull();
    });
    it('logs out every session on sign-out', async () => {
        putSession('a', 'prod', 'c1'); putSession('b', 'test', 'c2');
        const sent: string[] = [];
        await endAllSessions(async (env, s) => { sent.push(`${env}:${s}`); });
        expect(sent.sort()).toEqual(['prod:c1', 'test:c2']);
        expect(getSession('a')).toBeNull();
        dropSession('b');
    });
    it('reaps only idle sessions and logs them out', async () => {
        putSession('old', 'prod', 'c-old', 0); putSession('fresh', 'prod', 'c-fresh', IDLE_LIMIT_MS);
        const sent: string[] = [];
        const n = await reapExpired(async (_e, s) => { sent.push(s); }, IDLE_LIMIT_MS + 1000);
        expect(n).toBe(1);
        expect(sent).toEqual(['c-old']);
        expect(getSession('fresh', IDLE_LIMIT_MS + 1000)?.value).toBe('c-fresh');
        dropSession('fresh');
    });
});
