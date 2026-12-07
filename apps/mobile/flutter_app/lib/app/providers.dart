import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import '../core/dio_client.dart';
import '../core/env_config.dart';
import '../core/offline_draft_queue.dart';
import '../core/push_notification_service.dart';
import '../core/secure_token_storage.dart';
import '../data/models/app_models.dart';
import '../data/repositories/api_repositories.dart';

final secureTokenStorageProvider = Provider<SecureTokenStorage>((ref) {
  return SecureTokenStorage();
});

final offlineDraftQueueStoreProvider = Provider<OfflineDraftQueueStore>((ref) {
  return OfflineDraftQueueStore();
});

final apiClientProvider = Provider<ApiClient>((ref) {
  final storage = ref.read(secureTokenStorageProvider);
  return ApiClient(
    tokenStorage: storage,
    onSessionExpired: () {
      ref.read(authControllerProvider.notifier).handleSessionExpired();
    },
  );
});

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(
    apiClient: ref.read(apiClientProvider),
    tokenStorage: ref.read(secureTokenStorageProvider),
  );
});

final sellersRepositoryProvider = Provider<SellersRepository>((ref) {
  return SellersRepository(apiClient: ref.read(apiClientProvider));
});

final purchasesRepositoryProvider = Provider<PurchasesRepository>((ref) {
  return PurchasesRepository(apiClient: ref.read(apiClientProvider));
});

final notificationsRepositoryProvider = Provider<NotificationsRepository>((ref) {
  return NotificationsRepository(apiClient: ref.read(apiClientProvider));
});

final pushNotificationServiceProvider = Provider<PushNotificationService>((ref) {
  return PushNotificationService(
    tokenStorage: ref.read(secureTokenStorageProvider),
  );
});

class AuthState {
  final bool initialized;
  final bool loading;
  final AuthBootstrapStatus? bootstrapStatus;
  final AuthUserProfile? user;
  final String? error;

  const AuthState({
    this.initialized = false,
    this.loading = false,
    this.bootstrapStatus,
    this.user,
    this.error,
  });

  bool get isAuthenticated => user != null;

  AuthState copyWith({
    bool? initialized,
    bool? loading,
    AuthBootstrapStatus? bootstrapStatus,
    AuthUserProfile? user,
    bool clearUser = false,
    String? error,
  }) {
    return AuthState(
      initialized: initialized ?? this.initialized,
      loading: loading ?? this.loading,
      bootstrapStatus: bootstrapStatus ?? this.bootstrapStatus,
      user: clearUser ? null : (user ?? this.user),
      error: error,
    );
  }
}

class AuthController extends StateNotifier<AuthState> {
  final AuthRepository _authRepo;
  final SecureTokenStorage _storage;
  final ApiClient _apiClient;
  final PushNotificationService _pushService;

  AuthController({
    required AuthRepository authRepo,
    required SecureTokenStorage storage,
    required ApiClient apiClient,
    required PushNotificationService pushService,
  })  : _authRepo = authRepo,
        _storage = storage,
        _apiClient = apiClient,
        _pushService = pushService,
        super(const AuthState());

  Future<void> initialize() async {
    state = state.copyWith(loading: true, error: null);
    try {
      final savedUrl = await _storage.readBaseUrl();
      if (savedUrl != null && EnvConfig.isValidApiUrl(savedUrl)) {
        _apiClient.updateBaseUrl(savedUrl);
      }
      final bootstrap = await _authRepo.getBootstrapStatus();
      final tokens = await _storage.readTokens();
      AuthUserProfile? restoredUser;
      if (tokens != null) {
        try {
          restoredUser = await _authRepo.fetchMe();
        } catch (_) {
          await _storage.clearTokens();
        }
      }
      unawaited(_pushService.initializeSafely());
      state = AuthState(
        initialized: true,
        loading: false,
        bootstrapStatus: bootstrap,
        user: restoredUser,
      );
    } catch (e) {
      state = AuthState(
        initialized: true,
        loading: false,
        error: e.toString(),
      );
    }
  }

  Future<bool> login(String identifier, String password) async {
    state = state.copyWith(loading: true, error: null);
    try {
      final bundle = await _authRepo.login(
        identifier: identifier,
        password: password,
      );
      state = state.copyWith(loading: false, user: bundle.user, error: null);
      return true;
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
      return false;
    }
  }

  Future<void> logout() async {
    await _authRepo.logout();
    state = state.copyWith(clearUser: true, error: null);
  }

  void handleSessionExpired() {
    state = state.copyWith(
      clearUser: true,
      error: 'Session expired. Please sign in again.',
    );
  }
}

final authControllerProvider =
    StateNotifierProvider<AuthController, AuthState>((ref) {
  return AuthController(
    authRepo: ref.read(authRepositoryProvider),
    storage: ref.read(secureTokenStorageProvider),
    apiClient: ref.read(apiClientProvider),
    pushService: ref.read(pushNotificationServiceProvider),
  );
});

class OfflineSyncState {
  final List<OfflinePurchaseDraft> drafts;
  final bool syncing;
  final bool isOnline;
  final String? lastSyncSummary;

  const OfflineSyncState({
    this.drafts = const [],
    this.syncing = false,
    this.isOnline = true,
    this.lastSyncSummary,
  });

  OfflineSyncState copyWith({
    List<OfflinePurchaseDraft>? drafts,
    bool? syncing,
    bool? isOnline,
    String? lastSyncSummary,
  }) {
    return OfflineSyncState(
      drafts: drafts ?? this.drafts,
      syncing: syncing ?? this.syncing,
      isOnline: isOnline ?? this.isOnline,
      lastSyncSummary: lastSyncSummary,
    );
  }
}

class OfflineDraftQueueController extends StateNotifier<OfflineSyncState> {
  final OfflineDraftQueueStore _store;
  final PurchasesRepository _purchasesRepo;
  StreamSubscription<List<ConnectivityResult>>? _connSub;

  OfflineDraftQueueController({
    required OfflineDraftQueueStore store,
    required PurchasesRepository purchasesRepo,
  })  : _store = store,
        _purchasesRepo = purchasesRepo,
        super(const OfflineSyncState()) {
    _init();
  }

  Future<void> _init() async {
    final loaded = await _store.loadDrafts();
    state = state.copyWith(drafts: loaded);
    try {
      final results = await Connectivity().checkConnectivity();
      final online = results.any((r) => r != ConnectivityResult.none);
      state = state.copyWith(isOnline: online);
      _connSub = Connectivity().onConnectivityChanged.listen((nextResults) {
        final nowOnline = nextResults.any((r) => r != ConnectivityResult.none);
        state = state.copyWith(isOnline: nowOnline);
        if (nowOnline && state.drafts.isNotEmpty) {
          unawaited(syncPendingDrafts());
        }
      });
    } catch (_) {
      // Safe fallback in unit test environments without platform connectivity plugin.
    }
  }

  Future<void> queueDraft(OfflinePurchaseDraft draft) async {
    final updated = await _store.enqueue(draft);
    state = state.copyWith(
      drafts: updated,
      lastSyncSummary: 'Queued offline (${updated.length} pending sync — not completed).',
    );
  }

  Future<void> removeDraft(String localQueueId) async {
    final updated = await _store.remove(localQueueId);
    state = state.copyWith(drafts: updated);
  }

  Future<int> syncPendingDrafts() async {
    if (state.syncing || state.drafts.isEmpty) return 0;
    state = state.copyWith(syncing: true, lastSyncSummary: null);

    var syncedCount = 0;
    final remaining = <OfflinePurchaseDraft>[];

    for (final draft in state.drafts) {
      try {
        final resolvedDevices = <Map<String, dynamic>>[];
        for (final dev in draft.devices) {
          final rawImages = (dev['queuedPhotos'] as List<dynamic>? ?? [])
              .whereType<Map<String, dynamic>>()
              .toList();
          final uploadedImages = <Map<String, dynamic>>[];
          for (final img in rawImages) {
            final existingFileId = img['uploadedFileId'] as String?;
            if (existingFileId != null && existingFileId.isNotEmpty) {
              uploadedImages.add({'fileId': existingFileId, 'slot': img['slot']});
            } else if ((img['localBase64'] as String?)?.isNotEmpty == true) {
              final uploaded = await _purchasesRepo.uploadDevicePhoto(
                fileName: (img['fileName'] as String?) ?? 'device.jpg',
                mimeType: (img['mimeType'] as String?) ?? 'image/jpeg',
                base64Data: img['localBase64'] as String,
              );
              uploadedImages.add({'fileId': uploaded.id, 'slot': img['slot']});
            }
          }
          resolvedDevices.add({
            ...Map<String, dynamic>.from(dev)..remove('queuedPhotos'),
            'images': uploadedImages,
          });
        }

        await _purchasesRepo.createPurchase({
          'idempotencyKey': draft.idempotencyKey,
          'sellerId': draft.sellerId,
          'paymentMethod': draft.paymentMethod,
          if (draft.paymentReference != null && draft.paymentReference!.isNotEmpty)
            'paymentReference': draft.paymentReference,
          'adjustmentAmount': draft.adjustmentAmount,
          if (draft.adjustmentReason != null && draft.adjustmentReason!.isNotEmpty)
            'adjustmentReason': draft.adjustmentReason,
          if (draft.remarks != null && draft.remarks!.isNotEmpty)
            'remarks': draft.remarks,
          'declarationConfirmed': draft.declarationConfirmed,
          'termsAccepted': draft.termsAccepted,
          'sellerReviewedCompleteText': draft.sellerReviewedCompleteText,
          'acceptedByName': draft.acceptedByName,
          if (draft.employeeConfirmationNote != null)
            'employeeConfirmationNote': draft.employeeConfirmationNote,
          if (draft.sellerSignatureBase64 != null)
            'sellerSignatureBase64': draft.sellerSignatureBase64,
          'submitMode': draft.submitMode,
          'devices': resolvedDevices,
        });
        syncedCount += 1;
      } catch (e) {
        remaining.add(
          draft.copyWith(
            syncStatus: OfflineSyncStatus.syncFailed,
            lastSyncError: e.toString(),
          ),
        );
      }
    }

    await _store.saveAll(remaining);
    state = state.copyWith(
      drafts: remaining,
      syncing: false,
      lastSyncSummary: syncedCount > 0
          ? 'Synchronised $syncedCount offline draft(s) with server.'
          : (remaining.isNotEmpty ? remaining.first.lastSyncError : null),
    );
    return syncedCount;
  }

  @override
  void dispose() {
    _connSub?.cancel();
    super.dispose();
  }
}

final offlineDraftQueueProvider =
    StateNotifierProvider<OfflineDraftQueueController, OfflineSyncState>((ref) {
  return OfflineDraftQueueController(
    store: ref.read(offlineDraftQueueStoreProvider),
    purchasesRepo: ref.read(purchasesRepositoryProvider),
  );
});

class WizardDeviceDraft {
  final String key;
  final String brandId;
  final String modelId;
  final String brandName;
  final String modelName;
  final String color;
  final String serialNumber;
  final String conditionGrade;
  final String imei1;
  final String imei2;
  final double agreedUnitPrice;
  final bool screenOk;
  final bool batteryOk;
  final bool cameraOk;
  final bool accountLockCleared;
  final List<OfflineQueuedDevicePhoto> photos;

  const WizardDeviceDraft({
    required this.key,
    required this.brandId,
    required this.modelId,
    required this.brandName,
    required this.modelName,
    this.color = '',
    this.serialNumber = '',
    this.conditionGrade = 'GRADE_B_GOOD',
    this.imei1 = '',
    this.imei2 = '',
    this.agreedUnitPrice = 0,
    this.screenOk = true,
    this.batteryOk = true,
    this.cameraOk = true,
    this.accountLockCleared = true,
    this.photos = const [],
  });

  WizardDeviceDraft copyWith({
    String? brandId,
    String? modelId,
    String? brandName,
    String? modelName,
    String? color,
    String? serialNumber,
    String? conditionGrade,
    String? imei1,
    String? imei2,
    double? agreedUnitPrice,
    bool? screenOk,
    bool? batteryOk,
    bool? cameraOk,
    bool? accountLockCleared,
    List<OfflineQueuedDevicePhoto>? photos,
  }) {
    return WizardDeviceDraft(
      key: key,
      brandId: brandId ?? this.brandId,
      modelId: modelId ?? this.modelId,
      brandName: brandName ?? this.brandName,
      modelName: modelName ?? this.modelName,
      color: color ?? this.color,
      serialNumber: serialNumber ?? this.serialNumber,
      conditionGrade: conditionGrade ?? this.conditionGrade,
      imei1: imei1 ?? this.imei1,
      imei2: imei2 ?? this.imei2,
      agreedUnitPrice: agreedUnitPrice ?? this.agreedUnitPrice,
      screenOk: screenOk ?? this.screenOk,
      batteryOk: batteryOk ?? this.batteryOk,
      cameraOk: cameraOk ?? this.cameraOk,
      accountLockCleared: accountLockCleared ?? this.accountLockCleared,
      photos: photos ?? this.photos,
    );
  }
}

class PurchaseWizardState {
  final int currentStep; // 0..9 corresponding to Steps 1..10
  final String idempotencyKey;
  final SellerSummaryRow? selectedSeller;
  final List<WizardDeviceDraft> devices;
  final String paymentMethod;
  final String paymentReference;
  final double adjustmentAmount;
  final String adjustmentReason;
  final String remarks;
  final bool declarationConfirmed;
  final bool sellerReviewedCompleteText;
  final String acceptedByName;
  final String? sellerSignatureBase64;
  final String employeeConfirmationNote;
  final PurchaseDetailModel? submittedPurchase;
  final ReceiptSummaryModel? issuedReceipt;
  final bool queuedOffline;

  const PurchaseWizardState({
    this.currentStep = 0,
    required this.idempotencyKey,
    this.selectedSeller,
    this.devices = const [],
    this.paymentMethod = 'CASH',
    this.paymentReference = '',
    this.adjustmentAmount = 0,
    this.adjustmentReason = '',
    this.remarks = '',
    this.declarationConfirmed = false,
    this.sellerReviewedCompleteText = false,
    this.acceptedByName = '',
    this.sellerSignatureBase64,
    this.employeeConfirmationNote = '',
    this.submittedPurchase,
    this.issuedReceipt,
    this.queuedOffline = false,
  });

  double get subtotal =>
      devices.fold(0.0, (sum, item) => sum + item.agreedUnitPrice);

  double get totalAmount => subtotal + adjustmentAmount;

  PurchaseWizardState copyWith({
    int? currentStep,
    String? idempotencyKey,
    SellerSummaryRow? selectedSeller,
    List<WizardDeviceDraft>? devices,
    String? paymentMethod,
    String? paymentReference,
    double? adjustmentAmount,
    String? adjustmentReason,
    String? remarks,
    bool? declarationConfirmed,
    bool? sellerReviewedCompleteText,
    String? acceptedByName,
    String? sellerSignatureBase64,
    String? employeeConfirmationNote,
    PurchaseDetailModel? submittedPurchase,
    ReceiptSummaryModel? issuedReceipt,
    bool? queuedOffline,
  }) {
    return PurchaseWizardState(
      currentStep: currentStep ?? this.currentStep,
      idempotencyKey: idempotencyKey ?? this.idempotencyKey,
      selectedSeller: selectedSeller ?? this.selectedSeller,
      devices: devices ?? this.devices,
      paymentMethod: paymentMethod ?? this.paymentMethod,
      paymentReference: paymentReference ?? this.paymentReference,
      adjustmentAmount: adjustmentAmount ?? this.adjustmentAmount,
      adjustmentReason: adjustmentReason ?? this.adjustmentReason,
      remarks: remarks ?? this.remarks,
      declarationConfirmed: declarationConfirmed ?? this.declarationConfirmed,
      sellerReviewedCompleteText:
          sellerReviewedCompleteText ?? this.sellerReviewedCompleteText,
      acceptedByName: acceptedByName ?? this.acceptedByName,
      sellerSignatureBase64:
          sellerSignatureBase64 ?? this.sellerSignatureBase64,
      employeeConfirmationNote:
          employeeConfirmationNote ?? this.employeeConfirmationNote,
      submittedPurchase: submittedPurchase ?? this.submittedPurchase,
      issuedReceipt: issuedReceipt ?? this.issuedReceipt,
      queuedOffline: queuedOffline ?? this.queuedOffline,
    );
  }
}

class PurchaseWizardController extends StateNotifier<PurchaseWizardState> {
  static const _uuid = Uuid();

  PurchaseWizardController()
      : super(PurchaseWizardState(idempotencyKey: 'pur_${_uuid.v4()}'));

  void reset() {
    state = PurchaseWizardState(idempotencyKey: 'pur_${_uuid.v4()}');
  }

  void goToStep(int step) {
    state = state.copyWith(currentStep: step.clamp(0, 9));
  }

  void selectSeller(SellerSummaryRow seller) {
    state = state.copyWith(
      selectedSeller: seller,
      acceptedByName: seller.fullName,
    );
  }

  void upsertDevice(WizardDeviceDraft device) {
    final idx = state.devices.indexWhere((d) => d.key == device.key);
    if (idx >= 0) {
      final copy = [...state.devices];
      copy[idx] = device;
      state = state.copyWith(devices: copy);
    } else {
      state = state.copyWith(devices: [...state.devices, device]);
    }
  }

  void removeDevice(String key) {
    state = state.copyWith(
      devices: state.devices.where((d) => d.key != key).toList(),
    );
  }

  void updatePayment({
    String? paymentMethod,
    String? paymentReference,
    double? adjustmentAmount,
    String? adjustmentReason,
    String? remarks,
  }) {
    state = state.copyWith(
      paymentMethod: paymentMethod,
      paymentReference: paymentReference,
      adjustmentAmount: adjustmentAmount,
      adjustmentReason: adjustmentReason,
      remarks: remarks,
    );
  }

  void updateAgreement({
    bool? declarationConfirmed,
    bool? sellerReviewedCompleteText,
    String? acceptedByName,
    String? sellerSignatureBase64,
    String? employeeConfirmationNote,
  }) {
    state = state.copyWith(
      declarationConfirmed: declarationConfirmed,
      sellerReviewedCompleteText: sellerReviewedCompleteText,
      acceptedByName: acceptedByName,
      sellerSignatureBase64: sellerSignatureBase64,
      employeeConfirmationNote: employeeConfirmationNote,
    );
  }

  void markSubmitted(PurchaseDetailModel detail, {ReceiptSummaryModel? receipt}) {
    state = state.copyWith(
      submittedPurchase: detail,
      issuedReceipt: receipt,
      queuedOffline: false,
      currentStep: receipt != null ? 9 : 8,
    );
  }

  void markQueuedOffline() {
    state = state.copyWith(queuedOffline: true, currentStep: 8);
  }
}

final purchaseWizardProvider =
    StateNotifierProvider<PurchaseWizardController, PurchaseWizardState>((ref) {
  return PurchaseWizardController();
});
