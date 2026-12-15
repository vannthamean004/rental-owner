import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/services/password.js';

test('hashPassword produces a different hash for the same password', async () => {
  const firstHash = await hashPassword('correct horse battery staple');
  const secondHash = await hashPassword('correct horse battery staple');

  assert.notEqual(firstHash, secondHash);
  assert.notEqual(firstHash, 'correct horse battery staple');
  assert.match(firstHash, /^scrypt\$/);
});

test('verifyPassword accepts the correct password', async () => {
  const hash = await hashPassword('correct horse battery staple');

  assert.equal(await verifyPassword('correct horse battery staple', hash), true);
});

test('verifyPassword rejects an incorrect password', async () => {
  const hash = await hashPassword('correct horse battery staple');

  assert.equal(await verifyPassword('wrong password', hash), false);
});

test('verifyPassword rejects malformed hashes', async () => {
  assert.equal(await verifyPassword('password', 'not-a-valid-hash'), false);
});

test('hashPassword rejects short passwords', async () => {
  await assert.rejects(
    hashPassword('short'),
    /Password must be at least 8 characters/
  );
});
