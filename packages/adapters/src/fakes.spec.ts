import { describe, expect, it } from 'vitest';
import {
  FakeCallAdapter,
  FakeChatAdapter,
  FakeLiveAdapter,
  FakePaymentsAdapter,
  FakePushAdapter,
  FakeSafetyScanAdapter,
  FakeVerificationAdapter,
  FakeObjectStorageAdapter,
} from './fakes.js';

describe('adapter fakes', () => {
  it('satisfies the payments contract and rejects an empty webhook body', async () => {
    const payments = new FakePaymentsAdapter();
    expect(
      await payments.createCheckoutSession({
        paymentId: 'payment',
        kind: 'CREDITS',
        amountMinor: 100,
        currency: 'USD',
        returnUrl: 'http://localhost',
      }),
    ).toEqual({ url: 'http://localhost/fake-checkout', providerRef: 'fake-checkout-ref' });
    await expect(payments.cancelSubscription('sub', true)).resolves.toBeUndefined();
    await expect(payments.createRefund('payment', 50)).resolves.toEqual({
      providerRef: 'fake-refund-ref',
    });
    await expect(payments.submitDisputeEvidence('dispute', {})).resolves.toBeUndefined();
    await expect(
      payments.createPayout({
        creatorId: 'creator',
        credits: 5,
        amountMinor: 500,
        currency: 'USD',
      }),
    ).resolves.toEqual({ providerRef: 'fake-payout-ref' });
    expect(payments.verifyWebhook({}, Buffer.from('event'))).toEqual({
      eventId: 'fake-event',
      type: 'payment.succeeded',
      payload: {},
    });
    expect(() => payments.verifyWebhook({}, Buffer.alloc(0))).toThrow();
    await expect(payments.fetchObject('PAYMENT', 'ref')).resolves.toEqual({
      kind: 'PAYMENT',
      providerRef: 'ref',
    });
  });

  it('satisfies the verification contract', async () => {
    const verification = new FakeVerificationAdapter();
    expect(await verification.startCheck({ userId: 'user', kind: 'AGE' })).toEqual({
      url: 'http://localhost/fake-verification',
      providerRef: 'fake-verification-ref',
    });
    expect(verification.verifyWebhook({}, Buffer.from('payload')).eventId).toBe(
      'fake-verification-event',
    );
  });

  it('satisfies the chat, call and live contracts', async () => {
    const chat = new FakeChatAdapter();
    await expect(chat.ensureChannel('conversation', ['user', 'creator'])).resolves.toBeUndefined();
    await expect(chat.issueToken('user')).resolves.toBe('fake-chat-token');
    await expect(chat.closeChannel('conversation')).resolves.toBeUndefined();

    const call = new FakeCallAdapter();
    await expect(call.createRoom('booking')).resolves.toEqual({ roomId: 'fake-call-room' });
    await expect(call.issueJoinToken('room', 'user', 'GUEST', 60)).resolves.toBe('fake-call-token');
    await expect(call.endRoom('room')).resolves.toBeUndefined();
    await expect(call.getUsage('room')).resolves.toEqual({ participants: [] });

    const live = new FakeLiveAdapter();
    await expect(live.createStream('event')).resolves.toEqual({ roomId: 'fake-live-room' });
    await expect(live.issuePublishToken('room', 'creator', 60)).resolves.toBe('fake-publish-token');
    await expect(live.issuePlaybackToken('room', 'user', 60)).resolves.toBe('fake-playback-token');
    await expect(live.revoke('room', 'user')).resolves.toBeUndefined();
    await expect(live.endStream('room')).resolves.toBeUndefined();
    await expect(live.getUsage('room')).resolves.toEqual({ viewers: [] });
  });

  it('satisfies push, scanning and object storage contracts', async () => {
    await expect(
      new FakePushAdapter().send(['token'], { title: 'Test', body: 'Test', data: {} }),
    ).resolves.toEqual({ invalidTokens: [] });
    await expect(new FakeSafetyScanAdapter().scan('object', 'PHOTO')).resolves.toBe('CLEAR');
    const storage = new FakeObjectStorageAdapter();
    await expect(
      storage.createUploadGrant({
        bucket: 'creator-media',
        key: 'test',
        contentType: 'image/jpeg',
        expiresSeconds: 900,
      }),
    ).resolves.toEqual({ url: 'http://localhost/fake-object-upload' });
    await expect(
      storage.createDeliveryUrl({ bucket: 'creator-media', key: 'test', expiresSeconds: 60 }),
    ).resolves.toEqual({ url: 'http://localhost/fake-object-delivery' });
    await expect(
      storage.deleteObject({ bucket: 'creator-media', key: 'test' }),
    ).resolves.toBeUndefined();
  });
});
