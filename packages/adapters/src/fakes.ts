import type {
  CallAdapter,
  ChatAdapter,
  LiveAdapter,
  PaymentsAdapter,
  PushAdapter,
  SafetyScanAdapter,
  VerificationAdapter,
  ObjectStorageAdapter,
} from './interfaces.js';

export class FakeObjectStorageAdapter implements ObjectStorageAdapter {
  async createUploadGrant(input: {
    bucket: string;
    key: string;
    contentType: string;
    expiresSeconds: number;
  }): Promise<{ url: string }> {
    void input;
    return { url: 'http://localhost/fake-object-upload' };
  }

  async createDeliveryUrl(input: {
    bucket: string;
    key: string;
    expiresSeconds: number;
  }): Promise<{ url: string }> {
    void input;
    return { url: 'http://localhost/fake-object-delivery' };
  }

  async deleteObject(input: { bucket: string; key: string }): Promise<void> {
    void input;
  }
}

export class FakePaymentsAdapter implements PaymentsAdapter {
  async createCheckoutSession(input: {
    paymentId: string;
    kind: 'MEMBERSHIP' | 'CREDITS';
    amountMinor: number;
    currency: string;
    returnUrl: string;
  }): Promise<{ url: string; providerRef: string }> {
    void input;
    return { url: 'http://localhost/fake-checkout', providerRef: 'fake-checkout-ref' };
  }

  async cancelSubscription(providerSubscriptionId: string, atPeriodEnd: boolean): Promise<void> {
    void providerSubscriptionId;
    void atPeriodEnd;
  }

  async createRefund(
    providerPaymentId: string,
    amountMinor?: number,
  ): Promise<{ providerRef: string }> {
    void providerPaymentId;
    void amountMinor;
    return { providerRef: 'fake-refund-ref' };
  }

  async submitDisputeEvidence(providerDisputeId: string, evidence: object): Promise<void> {
    void providerDisputeId;
    void evidence;
  }

  async createPayout(input: {
    creatorId: string;
    credits: number;
    amountMinor: number;
    currency: string;
  }): Promise<{ providerRef: string }> {
    void input;
    return { providerRef: 'fake-payout-ref' };
  }

  verifyWebhook(
    headers: Record<string, string>,
    rawBody: Buffer,
  ): { eventId: string; type: string; payload: Record<string, unknown> } {
    void headers;
    if (rawBody.length === 0) {
      throw new Error('Fake payment webhook rejected an empty body');
    }
    return { eventId: 'fake-event', type: 'payment.succeeded', payload: {} };
  }

  async fetchObject(
    kind: 'PAYMENT' | 'SUBSCRIPTION' | 'DISPUTE',
    providerRef: string,
  ): Promise<Record<string, unknown>> {
    return { kind, providerRef };
  }
}

export class FakeVerificationAdapter implements VerificationAdapter {
  async startCheck(input: {
    userId: string;
    kind: 'AGE' | 'IDENTITY' | 'PAYOUT_KYC';
  }): Promise<{ url: string; providerRef: string }> {
    void input;
    return { url: 'http://localhost/fake-verification', providerRef: 'fake-verification-ref' };
  }

  verifyWebhook(
    headers: Record<string, string>,
    rawBody: Buffer,
  ): { eventId: string; type: string; payload: Record<string, unknown> } {
    void headers;
    void rawBody;
    return { eventId: 'fake-verification-event', type: 'verification.completed', payload: {} };
  }
}

export class FakeChatAdapter implements ChatAdapter {
  async ensureChannel(conversationId: string, memberIds: string[]): Promise<void> {
    void conversationId;
    void memberIds;
  }
  async issueToken(userId: string): Promise<string> {
    void userId;
    return 'fake-chat-token';
  }
  async closeChannel(conversationId: string): Promise<void> {
    void conversationId;
  }
}

export class FakeCallAdapter implements CallAdapter {
  async createRoom(bookingId: string): Promise<{ roomId: string }> {
    void bookingId;
    return { roomId: 'fake-call-room' };
  }
  async issueJoinToken(
    roomId: string,
    userId: string,
    role: 'HOST' | 'GUEST',
    ttlSec: number,
  ): Promise<string> {
    void roomId;
    void userId;
    void role;
    void ttlSec;
    return 'fake-call-token';
  }
  async endRoom(roomId: string): Promise<void> {
    void roomId;
  }
  async getUsage(roomId: string): Promise<{
    participants: { userId: string; seconds: number }[];
  }> {
    void roomId;
    return { participants: [] };
  }
}

export class FakeLiveAdapter implements LiveAdapter {
  async createStream(eventId: string): Promise<{ roomId: string }> {
    void eventId;
    return { roomId: 'fake-live-room' };
  }
  async issuePublishToken(roomId: string, creatorId: string, ttlSec: number): Promise<string> {
    void roomId;
    void creatorId;
    void ttlSec;
    return 'fake-publish-token';
  }
  async issuePlaybackToken(roomId: string, userId: string, ttlSec: number): Promise<string> {
    void roomId;
    void userId;
    void ttlSec;
    return 'fake-playback-token';
  }
  async revoke(roomId: string, userId: string): Promise<void> {
    void roomId;
    void userId;
  }
  async endStream(roomId: string): Promise<void> {
    void roomId;
  }
  async getUsage(roomId: string): Promise<{
    viewers: { userId: string; seconds: number }[];
  }> {
    void roomId;
    return { viewers: [] };
  }
}

export class FakePushAdapter implements PushAdapter {
  async send(
    tokens: string[],
    payload: { title: string; body: string; data: object },
  ): Promise<{ invalidTokens: string[] }> {
    void tokens;
    void payload;
    return { invalidTokens: [] };
  }
}

export class FakeSafetyScanAdapter implements SafetyScanAdapter {
  async scan(objectKey: string, kind: 'PHOTO' | 'VIDEO'): Promise<'CLEAR' | 'MATCH' | 'ERROR'> {
    void objectKey;
    void kind;
    return 'CLEAR';
  }
}
