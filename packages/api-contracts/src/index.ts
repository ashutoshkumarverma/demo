export const API_PREFIX = '/api/v1' as const;

export const API_ROUTES = {
  HEALTH: '/api/health',
  DOCS: '/api/docs',
  OPENAPI_JSON: '/api/openapi.json',
  V1: {
    SYSTEM_STATUS: `${API_PREFIX}/system/status`,
    CATALOG_BRANDS: `${API_PREFIX}/catalog/brands`,
    IMEI_VALIDATE: `${API_PREFIX}/imei/validate`,
    AUTH_BOOTSTRAP_STATUS: `${API_PREFIX}/auth/bootstrap-status`,
    AUTH_BOOTSTRAP_ADMIN: `${API_PREFIX}/auth/bootstrap-admin`,
    AUTH_REGISTER: `${API_PREFIX}/auth/register`,
    AUTH_LOGIN: `${API_PREFIX}/auth/login`,
    AUTH_REFRESH: `${API_PREFIX}/auth/refresh`,
    AUTH_LOGOUT: `${API_PREFIX}/auth/logout`,
    AUTH_FORGOT_PASSWORD: `${API_PREFIX}/auth/forgot-password`,
    AUTH_RESET_PASSWORD: `${API_PREFIX}/auth/reset-password`,
    AUTH_OTP_REQUEST: `${API_PREFIX}/auth/otp/request`,
    AUTH_ME: `${API_PREFIX}/auth/me`,
    USERS: `${API_PREFIX}/users`,
    ROLES: `${API_PREFIX}/roles`,
    PERMISSIONS: `${API_PREFIX}/permissions`,
    SELLERS: `${API_PREFIX}/sellers`,
    SELLERS_VERIFICATIONS: `${API_PREFIX}/sellers/verifications`,
    SELLERS_CHECK_DUPLICATE: `${API_PREFIX}/sellers/check-duplicate`,
    SELLERS_KYC_STATUS: `${API_PREFIX}/sellers/kyc-providers/status`,
    SELLERS_RETENTION_ENFORCE: `${API_PREFIX}/sellers/retention/enforce`,
    PARTIES: `${API_PREFIX}/parties`,
    DEVICES: `${API_PREFIX}/devices`,
    DEVICES_IMEIS: `${API_PREFIX}/devices/imeis`,
    PURCHASES: `${API_PREFIX}/purchases`,
    PURCHASES_DASHBOARD: `${API_PREFIX}/purchases/dashboard`,
    PURCHASES_ACTIVE_TERMS: `${API_PREFIX}/purchases/active-terms`,
    TERMS: `${API_PREFIX}/terms`,
    TERMS_ACTIVE: `${API_PREFIX}/terms/active`,
    RECEIPTS: `${API_PREFIX}/receipts`,
    RECEIPTS_VERIFY: `${API_PREFIX}/receipts/verify`,
    CHALLANS: `${API_PREFIX}/challans`,
    CHALLANS_VERIFY: `${API_PREFIX}/challans/verify`,
    DOCUMENTS: `${API_PREFIX}/documents`,
    DOCUMENTS_UPLOAD: `${API_PREFIX}/documents/upload`,
    DOCUMENTS_TEMPLATES: `${API_PREFIX}/documents/templates`,
    REPORTS_SUMMARY: `${API_PREFIX}/reports/summary`,
    REPORTS_ANALYTICS: `${API_PREFIX}/reports/analytics`,
    REPORTS_DAILY: `${API_PREFIX}/reports/daily`,
    REPORTS_PARTIES: `${API_PREFIX}/reports/parties`,
    REPORTS_BRANDS: `${API_PREFIX}/reports/brands`,
    REPORTS_EMPLOYEES: `${API_PREFIX}/reports/employees`,
    REPORTS_IMEIS: `${API_PREFIX}/reports/imeis`,
    REPORTS_FILTERS: `${API_PREFIX}/reports/filters`,
    REPORTS_EXPORT: `${API_PREFIX}/reports/export`,
    SETTINGS: `${API_PREFIX}/settings`,
    AUDIT_LOGS: `${API_PREFIX}/audit-logs`,
    NOTIFICATIONS: `${API_PREFIX}/notifications`,
    NOTIFICATIONS_READ_ALL: `${API_PREFIX}/notifications/read-all`,
  },
} as const;

export interface ApiMeta {
  requestId: string;
  timestamp: string;
  pagination?: PaginationMeta;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message?: string;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  meta: ApiMeta;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface SystemArchitectureSnapshot {
  service: string;
  version: string;
  environment: string;
  database: {
    engine: string;
    connected: boolean;
    schemaEntitiesCount: number;
    counts: {
      roles: number;
      permissions: number;
      brands: number;
      deviceModels: number;
      termsVersions: number;
      companySettings: number;
      purchases: number;
    };
  };
  storageDriver: string;
}

export interface CatalogModelItem {
  id: string;
  name: string;
  storageSpec: string;
  ramSpec: string | null;
}

export interface CatalogBrandItem {
  id: string;
  name: string;
  slug: string;
  models: CatalogModelItem[];
}

export interface ImeiCheckResult {
  normalized: string;
  isFormatValid: boolean;
  isLuhnValid: boolean;
  error?: string;
  disposition: string;
  matchedRecordsCount: number;
  matchedTransactions: Array<{
    transactionNumber: string;
    purchaseStatus: string;
    recordStatus: string;
    brand: string;
    model: string;
  }>;
}

export type UserAccountStatus = 'PENDING_APPROVAL' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

export interface AuthUserProfile {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  branchName: string;
  maxPurchaseLimit: string;
  roles: string[];
  permissions: string[];
}

export interface AuthBootstrapStatus {
  needsAdminSetup: boolean;
  otpConfigured: boolean;
  passwordAuthEnabled: boolean;
}

export interface AuthSessionBundle {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  expiresAt: string;
  user: AuthUserProfile;
}

export interface StaffUserRow {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  branchName: string;
  maxPurchaseLimit: string;
  status: UserAccountStatus;
  lastLoginAt: string | null;
  createdAt: string;
  roles: Array<{ code: string; name: string }>;
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissions: Array<{ code: string; module: string; description: string | null }>;
}

export type SellerCategory = 'INDIVIDUAL' | 'DEALER' | 'BUSINESS' | 'OTHER_AUTHORISED';
export type SellerRecordStatus = 'ACTIVE' | 'BLOCKED' | 'ARCHIVED';
export type AddressType = 'RESIDENTIAL' | 'BUSINESS' | 'PICKUP' | 'BILLING';
export type PaymentMethodType = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CREDIT_ADJUSTMENT';
export type KycProviderType =
  | 'SANDBOX_TEST_ADAPTER'
  | 'OFFICIALLY_ACCEPTED_ALT_ID'
  | 'DIGILOCKER'
  | 'APPROVED_KYC_PARTNER';
export type KycVerificationStatus =
  | 'NOT_STARTED'
  | 'PENDING'
  | 'VERIFIED'
  | 'FAILED'
  | 'EXPIRED'
  | 'MANUAL_REVIEW_REQUIRED';

export interface SellerSummaryRow {
  id: string;
  sellerCode: string;
  sellerType: SellerCategory;
  fullName: string;
  businessName: string | null;
  primaryPhone: string;
  email: string | null;
  status: SellerRecordStatus;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  latestVerificationStatus: KycVerificationStatus;
  latestVerificationProvider: KycProviderType | null;
  latestMaskedIdentifier: string | null;
  isSandboxVerification: boolean;
  purchaseCount: number;
  verificationCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SellerVerificationRecord {
  id: string;
  verificationRef: string;
  documentType: string;
  verificationProvider: KycProviderType;
  providerReferenceId: string | null;
  maskedIdentifier: string;
  isSandboxVerification: boolean;
  providerPayloadSummary: string | null;
  status: KycVerificationStatus;
  rejectionReason: string | null;
  verifiedBy: { id: string; fullName: string; employeeCode: string } | null;
  initiatedAt: string;
  verifiedAt: string | null;
  expiresAt: string | null;
  retentionUntil: string | null;
}

export interface SellerDetailDto {
  id: string;
  sellerCode: string;
  sellerType: SellerCategory;
  classificationNotes: string | null;
  fullName: string;
  businessName: string | null;
  primaryPhone: string;
  secondaryPhone: string | null;
  email: string | null;
  payoutMethod: PaymentMethodType | null;
  payoutAccountMasked: string | null;
  status: SellerRecordStatus;
  blockReason: string | null;
  retentionUntil: string | null;
  sensitiveAccessGranted: boolean;
  purchaseCount: number;
  addresses: Array<{
    id: string;
    addressType: AddressType;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    postalCode: string | null;
    country: string;
    isPrimary: boolean;
  }>;
  latestVerificationStatus: KycVerificationStatus;
  verifications: SellerVerificationRecord[];
  consents: Array<{
    id: string;
    consentRef: string;
    purpose: string;
    consentAccepted: boolean;
    capturedIp: string | null;
    consentedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface KycProviderStatusDto {
  externalProviderConfigured: boolean;
  activeDefaultProvider: KycProviderType;
  sandboxActive: boolean;
  warningBanner: string | null;
  providers: Array<{
    code: KycProviderType;
    displayName: string;
    configured: boolean;
    isSandbox: boolean;
    warningBanner?: string;
  }>;
}

export interface DuplicateSellerMatch {
  matchType: 'PHONE_EXACT' | 'NAME_AND_PIN_MATCH';
  id: string;
  sellerCode: string;
  fullName: string;
  sellerType: SellerCategory;
  status: SellerRecordStatus;
  city: string | null;
  postalCode: string | null;
  latestVerificationStatus: KycVerificationStatus;
}

export interface AuditLogRow {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: string | null;
  afterJson: string | null;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: {
    id: string;
    fullName: string;
    employeeCode: string;
    email: string;
  } | null;
}

export interface CompanySettingRow {
  id: string;
  settingKey: string;
  category: string;
  settingValueJson: string;
  description: string | null;
  updatedAt: string;
}

export type ConditionGradeType = 'GRADE_A_MINT' | 'GRADE_B_GOOD' | 'GRADE_C_FAIR' | 'GRADE_D_DAMAGED';

export type DeviceImageSlotType =
  | 'FRONT_SCREEN'
  | 'BACK_PANEL'
  | 'SIDES_FRAME'
  | 'IMEI_SCREEN'
  | 'DAMAGE_CLOSEUP'
  | 'ACCESSORIES_BOX';

export type PurchaseStatusType =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'PENDING_APPROVAL'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'VOIDED';

export type TermsVersionStatusType = 'DRAFT' | 'PUBLISHED' | 'RETIRED';
export type AcceptanceModeType = 'SELLER_SIGNATURE_CAPTURED' | 'SELLER_ATTESTED_WITH_WITNESS';

export interface TermsVersionDto {
  id: string;
  versionCode: string;
  title: string;
  content: string;
  contentHash: string;
  status: TermsVersionStatusType;
  requiresSellerSignature: boolean;
  isActive: boolean;
  publishedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
  acceptanceCount?: number;
}

export interface TermsAcceptanceRecordDto {
  id: string;
  purchaseId: string;
  transactionNumber: string;
  purchaseStatus: PurchaseStatusType;
  sellerId: string;
  sellerName: string;
  sellerCode: string;
  termsVersionId: string;
  versionCode: string;
  termsTitle: string;
  acceptedByName: string;
  sellerReviewedCompleteText: boolean;
  acceptanceMode: string;
  employeeConfirmedBy: { id: string; fullName: string; employeeCode: string } | null;
  employeeConfirmedAt: string | null;
  employeeConfirmationNote: string | null;
  signatureId: string | null;
  signatureContentUrl: string | null;
  snapshotHash: string;
  ipAddress: string | null;
  acceptedAt: string;
}

export interface ChallanCustomFieldDef {
  key: string;
  label: string;
  required?: boolean;
}

export interface ChallanFieldConfigDto {
  showPurchaseRef: boolean;
  showShipmentRef: boolean;
  showCourierTracking: boolean;
  showDeclaredValue: boolean;
  showTaxNotice: boolean;
  showImeiSerial: boolean;
  showColor: boolean;
  customFields: ChallanCustomFieldDef[];
}

export type ChallanPurposeType =
  | 'DEALER_PICKUP'
  | 'INTER_STATE_INWARD_COURIER'
  | 'BRANCH_TRANSFER'
  | 'WAREHOUSE_INWARD'
  | 'REPAIR_TRANSIT'
  | 'RETURN_DISPATCH';

export type ChallanStatusType = 'DRAFT' | 'DISPATCHED' | 'RECEIVED' | 'CANCELLED';

export type ChallanSignatureModeType =
  | 'VISUAL_SPECIMEN_IMAGE'
  | 'APPROVED_DSC_PENDING'
  | 'APPROVED_DSC_PROVIDER';

export interface DocumentTemplateDto {
  id: string;
  templateCode: string;
  name: string;
  templateType: 'PURCHASE_RECEIPT' | 'DELIVERY_CHALLAN';
  challanDocType: string;
  numberingFormat: string;
  companyName: string;
  tagline: string | null;
  addressLine: string;
  taxNumber: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  authorisedSignatoryName: string | null;
  authorisedSignatoryTitle: string | null;
  signatureMode: string;
  footerText: string | null;
  complianceNotice: string | null;
  fieldConfig: ChallanFieldConfigDto;
  logoFileId: string | null;
  logoContentUrl: string | null;
  stampFileId: string | null;
  stampContentUrl: string | null;
  letterheadFileId: string | null;
  letterheadContentUrl: string | null;
  letterheadMimeType: string | null;
  signatureFileId: string | null;
  signatureContentUrl: string | null;
  isDefault: boolean;
}

export interface DeliveryChallanItemDto {
  id: string;
  deviceId: string;
  deviceCode: string;
  brandName: string;
  modelName: string;
  storageSpec: string;
  color: string | null;
  serialNumber: string | null;
  imei1: string;
  imei2: string | null;
  quantity: number;
  declaredValue: string | null;
  notes: string | null;
}

export interface DeliveryChallanRecordDto {
  id: string;
  challanNumber: string;
  verificationCode: string | null;
  purpose: ChallanPurposeType;
  documentType: string;
  status: ChallanStatusType;
  challanDate: string;
  purchaseId: string | null;
  purchaseReference: string | null;
  shipmentReference: string | null;
  dispatchingPartyName: string;
  fromLocation: string;
  receivingPartyName: string;
  toLocation: string;
  destinationConfirmed: boolean;
  transportMode: string;
  courierName: string | null;
  trackingReference: string | null;
  handlerName: string;
  handlerPhone: string | null;
  vehicleNumber: string | null;
  authorisedSignatoryName: string | null;
  signatureMode: string;
  customFields: Record<string, string>;
  remarks: string | null;
  templateId: string | null;
  templateName: string | null;
  fileId: string | null;
  pdfSha256Checksum: string | null;
  reprintCount: number;
  lastReprintedAt: string | null;
  createdBy: { id: string; fullName: string; employeeCode: string };
  receivedBy: { id: string; fullName: string; employeeCode: string } | null;
  dispatchedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  contentUrl: string | null;
  downloadUrl: string | null;
  items: DeliveryChallanItemDto[];
}

export interface ChallanVerificationDto {
  valid: boolean;
  checksumVerified: boolean;
  message: string;
  challan: DeliveryChallanRecordDto;
}

export interface PurchaseReceiptRecordDto {
  id: string;
  receiptNumber: string;
  verificationCode: string;
  purchaseId: string;
  transactionNumber: string;
  purchaseStatus: PurchaseStatusType;
  sellerName: string;
  sellerCode: string;
  totalAmount: string;
  currencyCode: string;
  fileId: string;
  version: number;
  issueType: string;
  status: string;
  reprintCount: number;
  lastReprintedAt: string | null;
  reissueOfReceiptNumber: string | null;
  pdfSha256Checksum: string;
  generatedBy: { id: string; fullName: string; employeeCode: string };
  generatedAt: string;
  contentUrl: string;
  downloadUrl: string;
}

export interface ReceiptVerificationDto {
  valid: boolean;
  checksumVerified: boolean;
  message: string;
  receipt: PurchaseReceiptRecordDto;
}

export interface UploadedDocumentResult {
  id: string;
  referenceNumber: string;
  category: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  contentUrl: string;
}

export interface PurchaseSummaryRow {
  id: string;
  transactionNumber: string;
  sellerId: string;
  sellerName: string;
  sellerCode: string;
  sellerType: SellerCategory;
  sellerVerificationStatus: KycVerificationStatus;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  branchName: string;
  status: PurchaseStatusType;
  deviceCount: number;
  subtotalAmount: string;
  adjustmentAmount: string;
  totalAmount: string;
  paymentMethod: PaymentMethodType;
  paymentReference: string | null;
  termsAccepted: boolean;
  declarationConfirmed: boolean;
  purchasedAt: string;
  createdAt: string;
}

export interface PurchaseDetailDto {
  id: string;
  transactionNumber: string;
  idempotencyKey: string | null;
  status: PurchaseStatusType;
  branchName: string;
  currencyCode: string;
  subtotalAmount: string;
  adjustmentAmount: string;
  adjustmentReason: string | null;
  taxAmount: string;
  totalAmount: string;
  paymentMethod: PaymentMethodType;
  paymentReference: string | null;
  declarationConfirmed: boolean;
  remarks: string | null;
  purchasedAt: string;
  approvedAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  correctionOfPurchase: { id: string; transactionNumber: string; status: PurchaseStatusType } | null;
  correctedReissues: Array<{ id: string; transactionNumber: string; status: PurchaseStatusType }>;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; employeeCode: string; fullName: string; branchName: string };
  approvedBy: { id: string; employeeCode: string; fullName: string } | null;
  seller: {
    id: string;
    sellerCode: string;
    fullName: string;
    businessName: string | null;
    sellerType: SellerCategory;
    primaryPhone: string;
    status: SellerRecordStatus;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    latestVerificationStatus: KycVerificationStatus;
    verifications: Array<{
      id: string;
      verificationRef: string;
      verificationProvider: KycProviderType;
      maskedIdentifier: string;
      isSandboxVerification: boolean;
      status: KycVerificationStatus;
      verifiedAt: string | null;
    }>;
  };
  items: Array<{
    id: string;
    agreedUnitPrice: string;
    itemRemarks: string | null;
    device: {
      id: string;
      deviceCode: string;
      brand: { id: string; name: string };
      model: { id: string; name: string; storageSpec: string; ramSpec: string | null };
      color: string | null;
      serialNumber: string | null;
      conditionGrade: ConditionGradeType;
      functionalChecks: Record<string, boolean>;
      accessoriesIncluded: Record<string, boolean>;
      notes: string | null;
      imeis: Array<{
        id: string;
        slotIndex: number;
        imeiNumber: string;
        isValidLuhn: boolean;
        isPrimary: boolean;
        recordStatus: string;
        duplicateDisposition: string;
        overrideReason: string | null;
      }>;
      images: Array<{
        id: string;
        fileId: string;
        slot: DeviceImageSlotType;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        contentUrl: string;
      }>;
    };
  }>;
  termsAcceptance: {
    id: string;
    versionCode: string;
    title: string;
    acceptedByName: string;
    sellerReviewedCompleteText: boolean;
    acceptanceMode: string;
    employeeConfirmedBy: { id: string; fullName: string; employeeCode: string } | null;
    employeeConfirmedAt: string | null;
    employeeConfirmationNote: string | null;
    signatureId: string | null;
    signatureContentUrl: string | null;
    snapshotHash: string;
    snapshotContent: string | null;
    acceptedAt: string;
  } | null;
  signatures: Array<{
    id: string;
    signatureRef: string;
    signerRole: string;
    signerName: string;
    fileId: string;
    contentUrl: string;
    signedAt: string;
  }>;
  receipts: Array<{
    id: string;
    receiptNumber: string;
    verificationCode: string;
    fileId: string;
    version: number;
    issueType: string;
    status: string;
    reprintCount: number;
    lastReprintedAt: string | null;
    reissueOfReceiptNumber: string | null;
    pdfSha256Checksum: string;
    generatedBy: { id: string; fullName: string; employeeCode: string };
    generatedAt: string;
    contentUrl: string;
    downloadUrl: string;
  }>;
  deliveryChallans: Array<{
    id: string;
    challanNumber: string;
    verificationCode: string | null;
    purpose: string;
    documentType: string;
    status: string;
    challanDate: string;
    dispatchingPartyName: string;
    fromLocation: string;
    receivingPartyName: string;
    toLocation: string;
    transportMode: string;
    courierName: string | null;
    trackingReference: string | null;
    reprintCount: number;
    dispatchedAt: string | null;
    contentUrl: string | null;
    downloadUrl: string | null;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: PurchaseStatusType | null;
    toStatus: PurchaseStatusType;
    reason: string | null;
    changedBy: { id: string; fullName: string; employeeCode: string };
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    reason: string | null;
    actor: { id: string; fullName: string; employeeCode: string } | null;
    createdAt: string;
  }>;
}

export interface DashboardSummaryDto {
  totalPurchases: number;
  todaysPurchases: number;
  todaysPurchaseValue: string;
  monthlyPurchases: number;
  monthlyPurchaseValue: string;
  totalDevices: number;
  totalPurchaseValue: string;
  completedSpendTotal: string;
  registeredSellers: number;
  pendingVerification: number;
  pendingVerificationPurchases: number;
  pendingKycVerifications: number;
  pendingApprovalPurchases: number;
  completedPurchases: number;
  receiptsGenerated: number;
  challansGenerated: number;
  verifiedKycCount: number;
  unreadNotifications: number;
  recentPurchases: Array<{
    id: string;
    transactionNumber: string;
    sellerName: string;
    sellerCode: string;
    deviceCount: number;
    totalAmount: string;
    status: PurchaseStatusType;
    purchasedAt: string;
  }>;
}

export interface ReportsAnalyticsDto {
  summary: DashboardSummaryDto;
  byStatus: Array<{ status: string; count: number; totalAmount: string }>;
  byPaymentMethod: Array<{ paymentMethod: string; count: number; totalAmount: string }>;
  byBrand: Array<{ brandName: string; deviceCount: number; totalAmount: string }>;
  dailyTrend: Array<{ date: string; count: number; totalAmount: string }>;
}

export interface DeviceListRowDto {
  id: string;
  deviceCode: string;
  brandId: string;
  brandName: string;
  modelId: string;
  modelName: string;
  storageSpec: string;
  ramSpec: string | null;
  color: string | null;
  serialNumber: string | null;
  conditionGrade: ConditionGradeType;
  imeis: Array<{
    id: string;
    slotIndex: number;
    imeiNumber: string;
    isValidLuhn: boolean;
    recordStatus: string;
    duplicateDisposition: string;
  }>;
  primaryImageUrl: string | null;
  imageCount: number;
  purchase: {
    id: string;
    transactionNumber: string;
    status: PurchaseStatusType;
    purchasedAt: string;
    agreedUnitPrice: string;
    sellerName: string;
    sellerCode: string;
  } | null;
  challanCount: number;
  createdAt: string;
}

export interface DeviceDetailDto extends DeviceListRowDto {
  functionalChecks: Record<string, boolean>;
  accessoriesIncluded: Record<string, boolean>;
  notes: string | null;
  images: Array<{
    id: string;
    fileId: string;
    slot: DeviceImageSlotType;
    originalName: string;
    contentUrl: string;
  }>;
  challans: Array<{
    id: string;
    challanNumber: string;
    status: ChallanStatusType;
    challanDate: string;
    receivingPartyName: string;
    trackingReference: string | null;
  }>;
}

export interface ImeiRecordRowDto {
  id: string;
  imeiNumber: string;
  slotIndex: number;
  isValidLuhn: boolean;
  isPrimary: boolean;
  recordStatus: string;
  duplicateDisposition: string;
  overrideReason: string | null;
  overrideApprovedBy: { id: string; fullName: string; employeeCode: string } | null;
  deviceId: string;
  deviceCode: string;
  brandName: string;
  modelName: string;
  storageSpec: string;
  serialNumber: string | null;
  conditionGrade: ConditionGradeType;
  purchase: {
    id: string;
    transactionNumber: string;
    status: PurchaseStatusType;
    purchasedAt: string;
    sellerName: string;
    sellerCode: string;
  } | null;
  createdAt: string;
}

export interface SellerVerificationQueueRowDto {
  id: string;
  verificationRef: string;
  sellerId: string;
  sellerCode: string;
  sellerName: string;
  sellerType: SellerCategory;
  documentType: string;
  verificationProvider: KycProviderType;
  maskedIdentifier: string;
  isSandboxVerification: boolean;
  status: KycVerificationStatus;
  rejectionReason: string | null;
  verifiedBy: { id: string; fullName: string; employeeCode: string } | null;
  initiatedAt: string;
  verifiedAt: string | null;
  expiresAt: string | null;
  retentionUntil: string | null;
}

export interface NotificationRowDto {
  id: string;
  category: string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface PartyRowDto {
  id: string;
  partyCode: string;
  partyType: string;
  legalName: string;
  tradeName: string | null;
  primaryPhone: string;
  email: string | null;
  taxNumber: string | null;
  isBlocked: boolean;
  notes: string | null;
  createdAt: string;
}

export interface PermissionItemDto {
  id: string;
  code: string;
  module: string;
  description: string | null;
}

export interface EmployeeDashboardSummaryDto {
  todaysPurchases: number;
  todaysPurchaseValue: string;
  pendingTasks: number;
  pendingApprovals: number;
  pendingVerifications: number;
  draftCount: number;
  completedTransactions: number;
  unreadNotifications: number;
  recentPurchases: PurchaseSummaryRow[];
}

export type ReportDatePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'custom';

export type ReportDatasetType =
  | 'daily'
  | 'parties'
  | 'brands'
  | 'employees'
  | 'imeis'
  | 'purchases'
  | 'devices'
  | 'sellers'
  | 'challans'
  | 'receipts'
  | 'audit-logs';

export type ReportExportFormat = 'csv' | 'xlsx' | 'pdf';

export interface ReportFilterOptionsDto {
  sellers: Array<{ id: string; sellerCode: string; fullName: string }>;
  parties: Array<{ id: string; partyCode: string; legalName: string }>;
  brands: Array<{ id: string; name: string; models: Array<{ id: string; name: string; storageSpec: string }> }>;
  employees: Array<{ id: string; employeeCode: string; fullName: string; branchName: string }>;
  statuses: PurchaseStatusType[];
}

export interface DailyReportEmployeeSummaryItem {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  transactionCount: number;
  deviceCount: number;
  totalPurchaseValue: string;
  pendingTransactions: number;
  completedTransactions: number;
}

export interface DailyReportRowDto {
  date: string;
  transactionCount: number;
  deviceCount: number;
  totalPurchaseValue: string;
  pendingTransactions: number;
  completedTransactions: number;
  excludedTransactions: number;
  employeeSummary: DailyReportEmployeeSummaryItem[];
}

export interface DailyReportResponseDto {
  rows: DailyReportRowDto[];
  totals: {
    daysCount: number;
    transactionCount: number;
    deviceCount: number;
    totalPurchaseValue: string;
    pendingTransactions: number;
    completedTransactions: number;
    excludedTransactions: number;
  };
}

export interface PartyReportRowDto {
  partyKey: string;
  partyId: string | null;
  partyCode: string | null;
  sellerId: string | null;
  sellerCode: string | null;
  partyName: string;
  partyType: string;
  contactPhone: string;
  contactEmail: string | null;
  contactMasked: boolean;
  transactionCount: number;
  deviceCount: number;
  totalPurchaseValue: string;
  completedTransactions: number;
  pendingTransactions: number;
  firstPurchaseDate: string;
  latestPurchaseDate: string;
}

export interface BrandModelReportRowDto {
  brandId: string;
  brandName: string;
  modelId: string;
  modelName: string;
  storageSpec: string;
  deviceCount: number;
  transactionCount: number;
  totalPurchaseValue: string;
  averagePurchasePrice: string;
}

export interface EmployeeReportRowDto {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  branchName: string;
  purchaseCount: number;
  deviceCount: number;
  totalPurchaseValue: string;
  pendingTransactions: number;
  completedTransactions: number;
  excludedTransactions: number;
}

export interface ImeiReportRowDto {
  id: string;
  imei1: string;
  imei2: string | null;
  serialNumber: string | null;
  brandName: string;
  modelName: string;
  storageSpec: string;
  color: string | null;
  conditionGrade: string;
  deviceCode: string;
  agreedUnitPrice: string;
  purchaseId: string | null;
  transactionNumber: string | null;
  purchaseStatus: PurchaseStatusType | null;
  purchasedAt: string | null;
  sellerName: string | null;
  sellerCode: string | null;
  employeeName: string | null;
  recordStatus: string;
  duplicateDisposition: string;
  isValidLuhn: boolean;
}

