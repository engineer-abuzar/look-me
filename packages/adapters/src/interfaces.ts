export type NormalizedEvent = {
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
};

export interface PaymentsAdapter {
  createCheckoutSession(input: {
    paymentId: string;
    kind: 'MEMBERSHIP' | 'CREDITS';
    amountMinor: number;
    currency: string;
    returnUrl: string;
  }): Promise<{ url: string; providerRef: string }>;
  cancelSubscription(providerSubscriptionId: string, atPeriodEnd: boolean): Promise<void>;
  createRefund(providerPaymentId: string, amountMinor?: number): Promise<{ providerRef: string }>;
  submitDisputeEvidence(providerDisputeId: string, evidence: object): Promise<void>;
  createPayout(input: {
    creatorId: string;
    credits: number;
    amountMinor: number;
    currency: string;
  }): Promise<{ providerRef: string }>;
  verifyWebhook(headers: Record<string, string>, rawBody: Buffer): NormalizedEvent;
  fetchObject(
    kind: 'PAYMENT' | 'SUBSCRIPTION' | 'DISPUTE',
    providerRef: string,
  ): Promise<Record<string, unknown>>;
}

export interface VerificationAdapter {
  startCheck(input: {
    userId: string;
    kind: 'AGE' | 'IDENTITY' | 'PAYOUT_KYC';
  }): Promise<{ url: string; providerRef: string }>;
  verifyWebhook(headers: Record<string, string>, rawBody: Buffer): NormalizedEvent;
}

export interface ChatAdapter {
  ensureChannel(conversationId: string, memberIds: string[]): Promise<void>;
  issueToken(userId: string): Promise<string>;
  closeChannel(conversationId: string): Promise<void>;
}

export interface CallAdapter {
  createRoom(bookingId: string): Promise<{ roomId: string }>;
  issueJoinToken(
    roomId: string,
    userId: string,
    role: 'HOST' | 'GUEST',
    ttlSec: number,
  ): Promise<string>;
  endRoom(roomId: string): Promise<void>;
  getUsage(roomId: string): Promise<{
    participants: { userId: string; seconds: number }[];
  }>;
}

export interface LiveAdapter {
  createStream(eventId: string): Promise<{ roomId: string }>;
  issuePublishToken(roomId: string, creatorId: string, ttlSec: number): Promise<string>;
  issuePlaybackToken(roomId: string, userId: string, ttlSec: number): Promise<string>;
  revoke(roomId: string, userId: string): Promise<void>;
  endStream(roomId: string): Promise<void>;
  getUsage(roomId: string): Promise<{
    viewers: { userId: string; seconds: number }[];
  }>;
}

export interface PushAdapter {
  send(
    tokens: string[],
    payload: { title: string; body: string; data: object },
  ): Promise<{ invalidTokens: string[] }>;
}

export interface SafetyScanAdapter {
  scan(objectKey: string, kind: 'PHOTO' | 'VIDEO'): Promise<'CLEAR' | 'MATCH' | 'ERROR'>;
}

export interface ObjectStorageAdapter {
  createUploadGrant(input: {
    bucket: string;
    key: string;
    contentType: string;
    expiresSeconds: number;
  }): Promise<{ url: string }>;
  createDeliveryUrl(input: {
    bucket: string;
    key: string;
    expiresSeconds: number;
  }): Promise<{ url: string }>;
  deleteObject(input: { bucket: string; key: string }): Promise<void>;
}
