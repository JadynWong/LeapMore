import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { controlReceipt, controlResult } from '../src/data/cloud/controlReceipts.ts';
import { doorLockWaitMs, waitForDoorLock } from '../src/data/cloud/doorLockFeedback.ts';
import { awaitingControlEcho, matchesReportedCommand } from '../src/data/cloud/remote.ts';
import type { CarState } from '../src/data/types.ts';

test('door lock receipts support event IDs, message IDs and scalar IDs', () => {
  assert.deepEqual(controlReceipt({ data: { eventId: 'region-event' } }), { msgId: 'region-event', regionalResult: true });
  assert.deepEqual(controlReceipt({ data: { msgID: 'owner-message' } }), { msgId: 'owner-message', regionalResult: false });
  assert.deepEqual(controlReceipt({ msgId: 'outer-message', data: {} }), { msgId: 'outer-message', regionalResult: false });
  assert.deepEqual(controlReceipt({ data: 123456 }), { msgId: '123456', regionalResult: false });
  assert.equal(controlReceipt({ data: true }).msgId, null);
  assert.equal(controlReceipt({ data: 0 }).msgId, null);
});

test('only a known acknowledgement confirms a door lock', () => {
  assert.equal(controlResult({ result: 0, data: 1 }, true), 'confirmed');
  assert.equal(controlResult({ code: 0, data: { state: '1' } }, true), 'confirmed');
  assert.equal(controlResult({ code: 0, data: 0 }, true), 'pending');
  assert.equal(controlResult({ code: 0, data: { state: '0' } }, true), 'pending');
  assert.equal(controlResult({ code: 0, data: { status: 'FAILED', state: 1 } }, true), 'failed');
  assert.equal(controlResult({ code: 0, data: { status: 'success' } }, true), 'confirmed');
  assert.equal(controlResult({ code: 0, data: {} }, true), undefined);
  assert.equal(controlResult({ code: 0, data: true }, true), undefined);
  assert.equal(controlResult({ data: 1 }, true), undefined);
  assert.equal(controlResult({ code: 100, data: 1 }, true), undefined);
  assert.equal(controlResult({ code: 0, data: 1 }, false), undefined);
});

test('pending door lock feedback ends at its deadline and ignores a late response', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const controller = new AbortController();
  let reply!: (value: 'confirmed') => void;
  const result = waitForDoorLock(controller.signal, () => new Promise(resolve => { reply = resolve; }), async () => 'pending');
  t.mock.timers.tick(500);
  await setImmediate();
  assert.equal(typeof reply, 'function');
  t.mock.timers.tick(doorLockWaitMs - 500);
  assert.equal(await result, 'pending');
  reply('confirmed');
});

test('without a receipt only a fresh matching lock report can finish feedback', async t => {
  const sentAt = 1_000_000;
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: sentAt });
  const before = { reportedAt: sentAt - 1_000, locked: false } as CarState;
  const command = { kind: 'lock', locked: true } as const;
  let frame = { ...before, locked: true };
  let observed = false;
  const result = waitForDoorLock(new AbortController().signal, undefined, async () =>
    matchesReportedCommand(command, before, frame, sentAt) ? 'observed' : 'pending');
  void result.then(() => { observed = true; });
  t.mock.timers.tick(1_200);
  await setImmediate();
  assert.equal(observed, false);
  frame = { ...frame, reportedAt: sentAt + 1_500 };
  t.mock.timers.tick(2_800);
  assert.equal(await result, 'observed');
});

test('old and missing lock reports cannot replace a confirmed result', () => {
  const command = { kind: 'lock', locked: true } as const;
  const confirmation = { command, sentAt: 1_000_000, confirmedAt: 1_000_500 };
  const old = { reportedAt: 999_900, locked: false } as CarState;
  const now = 1_100_000;
  assert.equal(awaitingControlEcho(old, confirmation, now), true);
  assert.equal(awaitingControlEcho({ ...old, reportedAt: 1_000_200 }, confirmation, now), true);
  assert.equal(awaitingControlEcho({ ...old, reportedAt: now, locked: null }, confirmation, now), true);
  assert.equal(awaitingControlEcho({ ...old, reportedAt: 1_000_200, locked: true }, confirmation, now), false);
  assert.equal(awaitingControlEcho({ ...old, reportedAt: now }, confirmation, now), false);
});

test('switching vehicle cancels pending polls and ignores an in-flight receipt', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const controller = new AbortController();
  let reply!: (value: 'confirmed') => void;
  let receiptSignal: AbortSignal | undefined;
  let stateReads = 0;
  const result = waitForDoorLock(controller.signal, signal => {
    receiptSignal = signal;
    return new Promise(resolve => { reply = resolve; });
  }, async () => { stateReads++; return 'pending'; });
  t.mock.timers.tick(500);
  await setImmediate();
  assert.equal(receiptSignal?.aborted, false);
  controller.abort();
  assert.equal(await result, 'cancelled');
  assert.equal(receiptSignal?.aborted, true);
  reply('confirmed');
  t.mock.timers.tick(doorLockWaitMs);
  await setImmediate();
  assert.equal(stateReads, 0);
});
