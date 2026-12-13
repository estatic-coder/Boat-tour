import type { LanguageCode } from '@excursions/shared-types';

/** Documented CR-011 Stage 0c (contracts-v2.1) contract assumptions — awaits OpenCode Stage 0c tag. */
export type TripPhase = 'BOARDING' | 'CRUISING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED';

export type CallStatus =
  | 'QUEUED'
  | 'RINGING'
  | 'ANSWERED'
  | 'NO_ANSWER'
  | 'BUSY'
  | 'FAILED'
  | 'OPTED_OUT'
  | 'SKIPPED_NO_CONSENT'
  | 'SKIPPED_QUIET_HOURS';

export type CallResponse = 'COMING' | 'NEED_MORE_TIME' | 'NONE';

export type VoiceProviderMode = 'MOCK' | 'LIVE';

export interface VoicePreferencesDto {
  userId: string;
  phoneE164: string | null;
  maskedPhone: string;
  preferredLanguage: LanguageCode;
  voiceCallConsent: boolean;
  quietHoursHonor: boolean;
}

export interface IncomingCallPreviewDto {
  callId: string;
  campaignId: string;
  departureId: string;
  stopId: string;
  stopName: string;
  tourTitle: string;
  etaMinutes: number;
  callKind?: 'ARRIVAL' | 'WEATHER_CANCELLATION';
  cancellationReason?: string;
  mode: VoiceProviderMode;
  providerCallId: string | null;
  maskedPhone: string;
  language: LanguageCode;
  transcript: string;
  status: CallStatus;
  response: CallResponse;
  createdAt: string;
}

export interface GuideAlertsSummaryDto {
  departureId: string;
  stopName: string;
  answeredCount: number;
  comingCount: number;
  needMoreTimeCount: number;
  notReachedCount: number;
  needMoreTimeGuests: Array<{
    callId: string;
    bookingId: string;
    guestName: string;
    maskedPhone: string;
    language: LanguageCode;
    graceGranted: boolean;
  }>;
}

export interface VoiceCampaignCallRowDto {
  callId: string;
  bookingId: string;
  userId: string;
  guestName: string;
  maskedPhone: string;
  language: LanguageCode;
  status: CallStatus;
  attempts: number;
  response: CallResponse;
  fallbackChannel: 'NONE' | 'SMS' | 'PUSH';
  updatedAt: string;
}

export interface VoiceCampaignDto {
  campaignId: string;
  departureId: string;
  tourTitle: string;
  stopId: string;
  stopName: string;
  campaignKind?: 'ARRIVAL' | 'WEATHER_CANCELLATION';
  triggerReason?: string;
  cancellationReason?: string | null;
  mode: VoiceProviderMode;
  startedAt: string;
  completedAt: string | null;
  totalTargeted: number;
  answeredCount: number;
  comingCount: number;
  needMoreTimeCount: number;
  failedCount: number;
  scriptTemplates: Record<LanguageCode, string>;
  calls: VoiceCampaignCallRowDto[];
}
