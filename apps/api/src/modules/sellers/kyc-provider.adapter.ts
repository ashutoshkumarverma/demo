import crypto from 'node:crypto';
import type { KycProviderType, KycVerificationStatus } from '@masq/api-contracts';
import { AppHttpError } from '../../common/api-response.ts';

export const SANDBOX_WARNING_TEXT =
  'SANDBOX / TEST KYC ADAPTER ACTIVE: Simulated verification for development and staging only. This is NOT genuine UIDAI/Aadhaar authentication. Configure an authorised KYC partner or use Officially Accepted Alternative ID verification for live operations.';

export interface KycInitiateInput {
  sellerId: string;
  sellerName: string;
  documentType: string;
  maskedLastFour: string;
  consentRef: string;
  requestedOutcome?: 'PENDING' | 'MANUAL_REVIEW_REQUIRED';
}

export interface KycInitiateOutput {
  provider: KycProviderType;
  providerReferenceId: string;
  maskedIdentifier: string;
  status: KycVerificationStatus;
  isSandboxVerification: boolean;
  redirectUrl?: string;
  summary: Record<string, unknown>;
}

export interface KycCompleteInput {
  providerReferenceId: string;
  outcome: 'VERIFIED' | 'FAILED' | 'EXPIRED' | 'MANUAL_REVIEW_REQUIRED';
  reviewerNotes?: string;
  rejectionReason?: string;
}

export interface KycCompleteOutput {
  status: KycVerificationStatus;
  summary: Record<string, unknown>;
  rejectionReason?: string;
}

export interface IKycVerificationProvider {
  readonly providerCode: KycProviderType;
  readonly isSandbox: boolean;
  readonly displayName: string;
  readonly warningBanner?: string;
  isConfigured(): boolean;
  initiateVerification(input: KycInitiateInput): Promise<KycInitiateOutput>;
  completeVerification(input: KycCompleteInput): Promise<KycCompleteOutput>;
}

/**
 * Blocks any attempt to submit or store a 12-digit plaintext Aadhaar number.
 */
export function assertNoPlaintextAadhaar(rawValue: string, fieldLabel = 'identifier'): void {
  const compact = rawValue.replace(/[\s-]/g, '');
  if (/^\d{12}$/.test(compact)) {
    throw new AppHttpError(
      400,
      'PLAINTEXT_AADHAAR_PROHIBITED',
      `Plaintext 12-digit Aadhaar numbers must never be transmitted or stored in ${fieldLabel}. Provide only the last 4 digits or use an authorised KYC provider session.`,
    );
  }
}

export function buildMaskedDocumentId(documentType: string, lastFour: string): string {
  const clean = lastFour.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
  if (clean.length < 4) {
    throw new AppHttpError(400, 'INVALID_MASKED_IDENTIFIER', 'Provide the last 4 characters/digits of the document.');
  }
  if (documentType.toUpperCase().includes('AADHAAR')) {
    return `XXXX-XXXX-${clean}`;
  }
  return `XXXX-${clean}`;
}

export class SandboxTestKycProviderAdapter implements IKycVerificationProvider {
  readonly providerCode: KycProviderType = 'SANDBOX_TEST_ADAPTER';
  readonly isSandbox = true;
  readonly displayName = 'Sandbox / Test Aadhaar KYC Adapter (Non-Production)';
  readonly warningBanner = SANDBOX_WARNING_TEXT;

  isConfigured(): boolean {
    return true;
  }

  async initiateVerification(input: KycInitiateInput): Promise<KycInitiateOutput> {
    assertNoPlaintextAadhaar(input.maskedLastFour, 'maskedLastFour');
    const maskedIdentifier = buildMaskedDocumentId(input.documentType, input.maskedLastFour);
    const providerReferenceId = `SBX-KYC-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

    return {
      provider: this.providerCode,
      providerReferenceId,
      maskedIdentifier,
      status: input.requestedOutcome ?? 'PENDING',
      isSandboxVerification: true,
      summary: {
        adapter: 'SANDBOX_TEST_ADAPTER',
        disclaimer: SANDBOX_WARNING_TEXT,
        consentRef: input.consentRef,
        documentType: input.documentType,
        maskedIdentifier,
        initiatedAt: new Date().toISOString(),
      },
    };
  }

  async completeVerification(input: KycCompleteInput): Promise<KycCompleteOutput> {
    if (input.outcome === 'FAILED' && !input.rejectionReason) {
      return {
        status: 'FAILED',
        rejectionReason: 'Sandbox verification marked as failed.',
        summary: {
          adapter: 'SANDBOX_TEST_ADAPTER',
          disclaimer: SANDBOX_WARNING_TEXT,
          providerReferenceId: input.providerReferenceId,
          completedAt: new Date().toISOString(),
          outcome: 'FAILED',
        },
      };
    }

    return {
      status: input.outcome,
      rejectionReason: input.rejectionReason,
      summary: {
        adapter: 'SANDBOX_TEST_ADAPTER',
        disclaimer: SANDBOX_WARNING_TEXT,
        providerReferenceId: input.providerReferenceId,
        completedAt: new Date().toISOString(),
        outcome: input.outcome,
        ...(input.reviewerNotes ? { reviewerNotes: input.reviewerNotes } : {}),
      },
    };
  }
}

export class OfficialAlternativeIdAdapter implements IKycVerificationProvider {
  readonly providerCode: KycProviderType = 'OFFICIALLY_ACCEPTED_ALT_ID';
  readonly isSandbox = false;
  readonly displayName = 'Officially Accepted Alternative ID (Manual Admin Verification)';

  isConfigured(): boolean {
    return true;
  }

  async initiateVerification(input: KycInitiateInput): Promise<KycInitiateOutput> {
    assertNoPlaintextAadhaar(input.maskedLastFour, 'maskedLastFour');
    const maskedIdentifier = buildMaskedDocumentId(input.documentType, input.maskedLastFour);
    const providerReferenceId = `ALTID-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

    return {
      provider: this.providerCode,
      providerReferenceId,
      maskedIdentifier,
      status: 'MANUAL_REVIEW_REQUIRED',
      isSandboxVerification: false,
      summary: {
        adapter: 'OFFICIALLY_ACCEPTED_ALT_ID',
        documentType: input.documentType,
        maskedIdentifier,
        consentRef: input.consentRef,
        requiresAdminReview: true,
        initiatedAt: new Date().toISOString(),
      },
    };
  }

  async completeVerification(input: KycCompleteInput): Promise<KycCompleteOutput> {
    return {
      status: input.outcome,
      rejectionReason: input.rejectionReason,
      summary: {
        adapter: 'OFFICIALLY_ACCEPTED_ALT_ID',
        providerReferenceId: input.providerReferenceId,
        reviewedAt: new Date().toISOString(),
        outcome: input.outcome,
        ...(input.reviewerNotes ? { reviewerNotes: input.reviewerNotes } : {}),
      },
    };
  }
}

export class ApprovedExternalKycProviderAdapter implements IKycVerificationProvider {
  readonly providerCode: KycProviderType;
  readonly isSandbox = false;
  readonly displayName: string;

  constructor(providerCode: 'APPROVED_KYC_PARTNER' | 'DIGILOCKER' = 'APPROVED_KYC_PARTNER') {
    this.providerCode = providerCode;
    this.displayName =
      providerCode === 'DIGILOCKER'
        ? 'DigiLocker Authorised Verification Gateway'
        : 'Approved External KYC Partner Gateway';
  }

  isConfigured(): boolean {
    return Boolean(process.env.KYC_PROVIDER_BASE_URL && process.env.KYC_PROVIDER_API_KEY);
  }

  async initiateVerification(input: KycInitiateInput): Promise<KycInitiateOutput> {
    if (!this.isConfigured()) {
      throw new AppHttpError(
        501,
        'KYC_PROVIDER_NOT_CONFIGURED',
        `${this.displayName} requires KYC_PROVIDER_BASE_URL and KYC_PROVIDER_API_KEY environment configuration. Use SANDBOX_TEST_ADAPTER for testing or OFFICIALLY_ACCEPTED_ALT_ID for documented alternative ID review.`,
      );
    }

    assertNoPlaintextAadhaar(input.maskedLastFour, 'maskedLastFour');
    const baseUrl = process.env.KYC_PROVIDER_BASE_URL!.replace(/\/+$/, '');
    const response = await fetch(`${baseUrl}/verifications`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.KYC_PROVIDER_API_KEY}`,
      },
      body: JSON.stringify({
        sellerId: input.sellerId,
        consentRef: input.consentRef,
        documentType: input.documentType,
      }),
    });

    if (!response.ok) {
      throw new AppHttpError(502, 'KYC_PROVIDER_ERROR', 'External KYC verification provider returned an error.');
    }

    const payload = (await response.json()) as {
      referenceId?: string;
      redirectUrl?: string;
      maskedIdentifier?: string;
    };

    return {
      provider: this.providerCode,
      providerReferenceId: payload.referenceId || `EXT-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      maskedIdentifier: payload.maskedIdentifier || buildMaskedDocumentId(input.documentType, input.maskedLastFour),
      status: 'PENDING',
      isSandboxVerification: false,
      redirectUrl: payload.redirectUrl,
      summary: {
        adapter: this.providerCode,
        consentRef: input.consentRef,
        initiatedAt: new Date().toISOString(),
      },
    };
  }

  async completeVerification(input: KycCompleteInput): Promise<KycCompleteOutput> {
    if (!this.isConfigured()) {
      throw new AppHttpError(501, 'KYC_PROVIDER_NOT_CONFIGURED', 'External KYC provider is not configured.');
    }
    return {
      status: input.outcome,
      rejectionReason: input.rejectionReason,
      summary: {
        adapter: this.providerCode,
        providerReferenceId: input.providerReferenceId,
        completedAt: new Date().toISOString(),
        outcome: input.outcome,
      },
    };
  }
}

export function resolveKycProvider(providerCode?: KycProviderType): IKycVerificationProvider {
  const configuredEnv = (process.env.KYC_DEFAULT_PROVIDER || '').toUpperCase() as KycProviderType;
  const target = providerCode || configuredEnv || 'SANDBOX_TEST_ADAPTER';

  switch (target) {
    case 'DIGILOCKER':
      return new ApprovedExternalKycProviderAdapter('DIGILOCKER');
    case 'APPROVED_KYC_PARTNER':
      return new ApprovedExternalKycProviderAdapter('APPROVED_KYC_PARTNER');
    case 'OFFICIALLY_ACCEPTED_ALT_ID':
      return new OfficialAlternativeIdAdapter();
    case 'SANDBOX_TEST_ADAPTER':
    default:
      return new SandboxTestKycProviderAdapter();
  }
}

export function getKycProviderStatusSnapshot() {
  const approvedPartner = new ApprovedExternalKycProviderAdapter('APPROVED_KYC_PARTNER');
  const digiLocker = new ApprovedExternalKycProviderAdapter('DIGILOCKER');
  const sandbox = new SandboxTestKycProviderAdapter();
  const altId = new OfficialAlternativeIdAdapter();
  const externalConfigured = approvedPartner.isConfigured();

  return {
    externalProviderConfigured: externalConfigured,
    activeDefaultProvider: externalConfigured ? 'APPROVED_KYC_PARTNER' : 'SANDBOX_TEST_ADAPTER',
    sandboxActive: !externalConfigured,
    warningBanner: externalConfigured ? null : SANDBOX_WARNING_TEXT,
    providers: [
      {
        code: sandbox.providerCode,
        displayName: sandbox.displayName,
        configured: sandbox.isConfigured(),
        isSandbox: sandbox.isSandbox,
        warningBanner: sandbox.warningBanner,
      },
      {
        code: altId.providerCode,
        displayName: altId.displayName,
        configured: altId.isConfigured(),
        isSandbox: altId.isSandbox,
      },
      {
        code: digiLocker.providerCode,
        displayName: digiLocker.displayName,
        configured: digiLocker.isConfigured(),
        isSandbox: digiLocker.isSandbox,
      },
      {
        code: approvedPartner.providerCode,
        displayName: approvedPartner.displayName,
        configured: approvedPartner.isConfigured(),
        isSandbox: approvedPartner.isSandbox,
      },
    ],
  };
}
