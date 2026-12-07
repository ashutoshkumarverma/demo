import '../../core/dio_client.dart';
import '../../core/secure_token_storage.dart';
import '../models/app_models.dart';

class AuthRepository {
  final ApiClient apiClient;
  final SecureTokenStorage tokenStorage;

  AuthRepository({required this.apiClient, required this.tokenStorage});

  Future<AuthBootstrapStatus> getBootstrapStatus() {
    return apiClient.request(
      path: '/api/v1/auth/bootstrap-status',
      parser: (json) =>
          AuthBootstrapStatus.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<AuthSessionBundle> login({
    required String identifier,
    required String password,
  }) async {
    final session = await apiClient.request(
      path: '/api/v1/auth/login',
      method: 'POST',
      data: {'identifier': identifier.trim(), 'password': password},
      parser: (json) =>
          AuthSessionBundle.fromJson(json as Map<String, dynamic>),
    );
    await tokenStorage.saveTokens(
      StoredSessionTokens(
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresAt: session.expiresAt,
      ),
    );
    return session;
  }

  Future<AuthUserProfile> fetchMe() {
    return apiClient.request(
      path: '/api/v1/auth/me',
      parser: (json) => AuthUserProfile.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<void> requestOtp({
    required String recipient,
    required String channel,
  }) {
    return apiClient.request<void>(
      path: '/api/v1/auth/otp/request',
      method: 'POST',
      data: {'recipient': recipient.trim(), 'channel': channel},
      parser: (_) {},
    );
  }

  Future<String> requestPasswordReset(String email) {
    return apiClient.request(
      path: '/api/v1/auth/forgot-password',
      method: 'POST',
      data: {'email': email.trim()},
      parser: (json) =>
          ((json as Map<String, dynamic>)['message'] as String?) ??
          'If an active account exists, password reset instructions have been issued.',
    );
  }

  Future<void> resetPassword({
    required String token,
    required String newPassword,
  }) {
    return apiClient.request<void>(
      path: '/api/v1/auth/reset-password',
      method: 'POST',
      data: {'token': token.trim(), 'newPassword': newPassword},
      parser: (_) {},
    );
  }

  Future<void> logout() async {
    final tokens = await tokenStorage.readTokens();
    try {
      await apiClient.request<void>(
        path: '/api/v1/auth/logout',
        method: 'POST',
        data: {'refreshToken': tokens?.refreshToken},
        parser: (_) {},
      );
    } catch (_) {
      // Ignore network failure during logout; always clear local secure vault.
    } finally {
      await tokenStorage.clearTokens();
    }
  }
}

class SellersRepository {
  final ApiClient apiClient;

  SellersRepository({required this.apiClient});

  Future<List<SellerSummaryRow>> listSellers({String search = ''}) {
    return apiClient.request(
      path: '/api/v1/sellers',
      queryParameters: {
        'limit': 30,
        if (search.trim().isNotEmpty) 'search': search.trim(),
      },
      parser: (json) => ((json as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(SellerSummaryRow.fromJson)
          .toList(),
    );
  }

  Future<SellerDetail> getSellerById(String sellerId) {
    return apiClient.request(
      path: '/api/v1/sellers/$sellerId',
      parser: (json) => SellerDetail.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<SellerSummaryRow> registerSeller(Map<String, dynamic> payload) {
    return apiClient.request(
      path: '/api/v1/sellers',
      method: 'POST',
      data: payload,
      parser: (json) => SellerSummaryRow.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<String> recordConsent(String sellerId, String consentText) {
    return apiClient.request(
      path: '/api/v1/sellers/$sellerId/verifications/consent',
      method: 'POST',
      data: {
        'purpose': 'SELLER_IDENTITY_KYC',
        'consentText': consentText,
        'consentAccepted': true,
        'capturedDevice': 'MasQ Android Employee App',
      },
      parser: (json) => ((json as Map<String, dynamic>)['id'] as String?) ?? '',
    );
  }

  Future<SellerVerificationRecord> initiateKyc({
    required String sellerId,
    required String consentId,
    required String provider,
    required String documentType,
    required String maskedLastFour,
  }) {
    return apiClient.request(
      path: '/api/v1/sellers/$sellerId/verifications/initiate',
      method: 'POST',
      data: {
        'consentId': consentId,
        'provider': provider,
        'documentType': documentType,
        'maskedLastFour': maskedLastFour.trim(),
      },
      parser: (json) =>
          SellerVerificationRecord.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<void> completeSandboxVerification({
    required String sellerId,
    required String verificationId,
    required String outcome,
  }) {
    return apiClient.request<void>(
      path: '/api/v1/sellers/$sellerId/verifications/$verificationId/complete',
      method: 'POST',
      data: {'mode': 'provider_callback', 'outcome': outcome},
      parser: (_) {},
    );
  }
}

class PurchasesRepository {
  final ApiClient apiClient;

  PurchasesRepository({required this.apiClient});

  Future<EmployeeDashboardSummary> fetchDashboardSummary() {
    return apiClient.request(
      path: '/api/v1/purchases/dashboard',
      parser: (json) =>
          EmployeeDashboardSummary.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<List<CatalogBrandItem>> fetchCatalogBrands() {
    return apiClient.request(
      path: '/api/v1/catalog/brands',
      parser: (json) => ((json as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(CatalogBrandItem.fromJson)
          .toList(),
    );
  }

  Future<ImeiCheckResult> validateImei(String imeiNumber) {
    return apiClient.request(
      path: '/api/v1/imei/validate',
      method: 'POST',
      data: {'imeiNumber': imeiNumber},
      parser: (json) => ImeiCheckResult.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<TermsVersionModel> fetchActiveTerms() {
    return apiClient.request(
      path: '/api/v1/purchases/active-terms',
      parser: (json) => TermsVersionModel.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<List<PurchaseSummaryRow>> listPurchases({
    String search = '',
    String status = '',
  }) {
    return apiClient.request(
      path: '/api/v1/purchases',
      queryParameters: {
        'limit': 30,
        if (search.trim().isNotEmpty) 'search': search.trim(),
        if (status.isNotEmpty) 'status': status,
      },
      parser: (json) => ((json as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(PurchaseSummaryRow.fromJson)
          .toList(),
    );
  }

  Future<PurchaseDetailModel> getPurchaseById(String purchaseId) {
    return apiClient.request(
      path: '/api/v1/purchases/$purchaseId',
      parser: (json) =>
          PurchaseDetailModel.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<PurchaseDetailModel> createPurchase(Map<String, dynamic> payload) {
    return apiClient.request(
      path: '/api/v1/purchases',
      method: 'POST',
      data: payload,
      parser: (json) =>
          PurchaseDetailModel.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<ReceiptSummaryModel> issueOrFetchReceipt(String purchaseId) {
    return apiClient.request(
      path: '/api/v1/purchases/$purchaseId/receipts',
      method: 'POST',
      parser: (json) =>
          ReceiptSummaryModel.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<UploadedDocumentModel> uploadDevicePhoto({
    required String fileName,
    required String mimeType,
    required String base64Data,
  }) {
    return apiClient.request(
      path: '/api/v1/documents/upload',
      method: 'POST',
      data: {
        'category': 'DEVICE_IMAGE',
        'fileName': fileName,
        'mimeType': mimeType,
        'base64Data': base64Data,
      },
      parser: (json) =>
          UploadedDocumentModel.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<DeliveryChallanModel> createChallan(Map<String, dynamic> payload) {
    return apiClient.request(
      path: '/api/v1/challans',
      method: 'POST',
      data: payload,
      parser: (json) =>
          DeliveryChallanModel.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<List<int>> downloadProtectedPdf(String contentUrl) {
    return apiClient.downloadBytes(contentUrl);
  }
}

class NotificationsRepository {
  final ApiClient apiClient;

  NotificationsRepository({required this.apiClient});

  Future<List<AppNotificationModel>> listNotifications() {
    return apiClient.request(
      path: '/api/v1/notifications',
      queryParameters: const {'limit': 40},
      parser: (json) => ((json as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(AppNotificationModel.fromJson)
          .toList(),
    );
  }

  Future<void> markRead(String notificationId) {
    return apiClient.request<void>(
      path: '/api/v1/notifications/$notificationId/read',
      method: 'PATCH',
      parser: (_) {},
    );
  }

  Future<void> markAllRead() {
    return apiClient.request<void>(
      path: '/api/v1/notifications/read-all',
      method: 'PATCH',
      parser: (_) {},
    );
  }
}
