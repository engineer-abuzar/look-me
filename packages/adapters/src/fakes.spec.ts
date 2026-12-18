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
  it('provide the documented fake implementations locally', async () => {
    expect(
      await new FakePaymentsAdapter().createCheckoutSession({
        paymentId: 'payment',
        kind: 'CREDITS',
        amountMinor: 100,
        currency: 'USD',
        returnUrl: 'http://localhost',
      }),
    ).toEqual({ url: 'http://localhost/fake-checkout', providerRef: 'fake-checkout-ref' });
    expect(await new FakeVerificationAdapter().startCheck({ userId: 'user', kind: 'AGE' })).toEqual(
      {
        url: 'http://localhost/fake-verification',
        providerRef: 'fake-verification-ref',
      },
    );
    await expect(new FakeChatAdapter().issueToken('user')).resolves.toBe('fake-chat-token');
    await expect(new FakeCallAdapter().issueJoinToken('room', 'user', 'GUEST', 60)).resolves.toBe(
      'fake-call-token',
    );
    await expect(new FakeLiveAdapter().issuePlaybackToken('room', 'user', 60)).resolves.toBe(
      'fake-playback-token',
    );
    await expect(
      new FakePushAdapter().send([], { title: 'Test', body: 'Test', data: {} }),
    ).resolves.toEqual({ invalidTokens: [] });
    await expect(new FakeSafetyScanAdapter().scan('object', 'PHOTO')).resolves.toBe('CLEAR');
    await expect(
      new FakeObjectStorageAdapter().createUploadGrant({
        bucket: 'creator-media',
        key: 'test',
        contentType: 'image/jpeg',
        expiresSeconds: 900,
      }),
    ).resolves.toEqual({ url: 'http://localhost/fake-object-upload' });
  });
});
