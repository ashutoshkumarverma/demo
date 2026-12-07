import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

enum OfflineSyncStatus {
  queuedNotSubmitted,
  syncing,
  syncFailed,
}

class OfflineQueuedDevicePhoto {
  final String slot;
  final String fileName;
  final String mimeType;
  final String? uploadedFileId;
  final String? localBase64;

  const OfflineQueuedDevicePhoto({
    required this.slot,
    required this.fileName,
    required this.mimeType,
    this.uploadedFileId,
    this.localBase64,
  });

  Map<String, dynamic> toJson() => {
        'slot': slot,
        'fileName': fileName,
        'mimeType': mimeType,
        'uploadedFileId': uploadedFileId,
        'localBase64': localBase64,
      };

  factory OfflineQueuedDevicePhoto.fromJson(Map<String, dynamic> json) {
    return OfflineQueuedDevicePhoto(
      slot: (json['slot'] as String?) ?? 'FRONT_SCREEN',
      fileName: (json['fileName'] as String?) ?? 'photo.jpg',
      mimeType: (json['mimeType'] as String?) ?? 'image/jpeg',
      uploadedFileId: json['uploadedFileId'] as String?,
      localBase64: json['localBase64'] as String?,
    );
  }
}

class OfflinePurchaseDraft {
  final String localQueueId;
  final String idempotencyKey;
  final String sellerId;
  final String sellerName;
  final String paymentMethod;
  final String? paymentReference;
  final double adjustmentAmount;
  final String? adjustmentReason;
  final String? remarks;
  final bool declarationConfirmed;
  final bool termsAccepted;
  final bool sellerReviewedCompleteText;
  final String acceptedByName;
  final String? employeeConfirmationNote;
  final String? sellerSignatureBase64;
  final String submitMode; // SAVE_DRAFT or SUBMIT
  final List<Map<String, dynamic>> devices;
  final OfflineSyncStatus syncStatus;
  final String? lastSyncError;
  final String createdAtIso;
  final double totalAmount;

  /// Explicitly guarantees offline drafts NEVER report as completed purchases.
  bool get isCompletedPurchase => false;

  String get displayStatusLabel {
    switch (syncStatus) {
      case OfflineSyncStatus.syncing:
        return 'SYNCING TO SERVER';
      case OfflineSyncStatus.syncFailed:
        return 'SYNC ATTENTION NEEDED';
      case OfflineSyncStatus.queuedNotSubmitted:
        return 'OFFLINE QUEUED · NOT COMPLETED';
    }
  }

  const OfflinePurchaseDraft({
    required this.localQueueId,
    required this.idempotencyKey,
    required this.sellerId,
    required this.sellerName,
    required this.paymentMethod,
    this.paymentReference,
    required this.adjustmentAmount,
    this.adjustmentReason,
    this.remarks,
    required this.declarationConfirmed,
    required this.termsAccepted,
    required this.sellerReviewedCompleteText,
    required this.acceptedByName,
    this.employeeConfirmationNote,
    this.sellerSignatureBase64,
    required this.submitMode,
    required this.devices,
    this.syncStatus = OfflineSyncStatus.queuedNotSubmitted,
    this.lastSyncError,
    required this.createdAtIso,
    required this.totalAmount,
  });

  OfflinePurchaseDraft copyWith({
    OfflineSyncStatus? syncStatus,
    String? lastSyncError,
  }) {
    return OfflinePurchaseDraft(
      localQueueId: localQueueId,
      idempotencyKey: idempotencyKey,
      sellerId: sellerId,
      sellerName: sellerName,
      paymentMethod: paymentMethod,
      paymentReference: paymentReference,
      adjustmentAmount: adjustmentAmount,
      adjustmentReason: adjustmentReason,
      remarks: remarks,
      declarationConfirmed: declarationConfirmed,
      termsAccepted: termsAccepted,
      sellerReviewedCompleteText: sellerReviewedCompleteText,
      acceptedByName: acceptedByName,
      employeeConfirmationNote: employeeConfirmationNote,
      sellerSignatureBase64: sellerSignatureBase64,
      submitMode: submitMode,
      devices: devices,
      syncStatus: syncStatus ?? this.syncStatus,
      lastSyncError: lastSyncError,
      createdAtIso: createdAtIso,
      totalAmount: totalAmount,
    );
  }

  Map<String, dynamic> toJson() => {
        'localQueueId': localQueueId,
        'idempotencyKey': idempotencyKey,
        'sellerId': sellerId,
        'sellerName': sellerName,
        'paymentMethod': paymentMethod,
        'paymentReference': paymentReference,
        'adjustmentAmount': adjustmentAmount,
        'adjustmentReason': adjustmentReason,
        'remarks': remarks,
        'declarationConfirmed': declarationConfirmed,
        'termsAccepted': termsAccepted,
        'sellerReviewedCompleteText': sellerReviewedCompleteText,
        'acceptedByName': acceptedByName,
        'employeeConfirmationNote': employeeConfirmationNote,
        'sellerSignatureBase64': sellerSignatureBase64,
        'submitMode': submitMode,
        'devices': devices,
        'syncStatus': syncStatus.name,
        'lastSyncError': lastSyncError,
        'createdAtIso': createdAtIso,
        'totalAmount': totalAmount,
      };

  factory OfflinePurchaseDraft.fromJson(Map<String, dynamic> json) {
    final statusName = json['syncStatus'] as String? ?? 'queuedNotSubmitted';
    final status = OfflineSyncStatus.values.firstWhere(
      (s) => s.name == statusName,
      orElse: () => OfflineSyncStatus.queuedNotSubmitted,
    );
    return OfflinePurchaseDraft(
      localQueueId: (json['localQueueId'] as String?) ?? '',
      idempotencyKey: (json['idempotencyKey'] as String?) ?? '',
      sellerId: (json['sellerId'] as String?) ?? '',
      sellerName: (json['sellerName'] as String?) ?? 'Seller',
      paymentMethod: (json['paymentMethod'] as String?) ?? 'CASH',
      paymentReference: json['paymentReference'] as String?,
      adjustmentAmount: (json['adjustmentAmount'] as num?)?.toDouble() ?? 0.0,
      adjustmentReason: json['adjustmentReason'] as String?,
      remarks: json['remarks'] as String?,
      declarationConfirmed: (json['declarationConfirmed'] as bool?) ?? false,
      termsAccepted: (json['termsAccepted'] as bool?) ?? false,
      sellerReviewedCompleteText:
          (json['sellerReviewedCompleteText'] as bool?) ?? false,
      acceptedByName: (json['acceptedByName'] as String?) ?? '',
      employeeConfirmationNote: json['employeeConfirmationNote'] as String?,
      sellerSignatureBase64: json['sellerSignatureBase64'] as String?,
      submitMode: (json['submitMode'] as String?) ?? 'SUBMIT',
      devices: ((json['devices'] as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .toList(),
      syncStatus: status,
      lastSyncError: json['lastSyncError'] as String?,
      createdAtIso: (json['createdAtIso'] as String?) ??
          DateTime.now().toUtc().toIso8601String(),
      totalAmount: (json['totalAmount'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class OfflineDraftQueueStore {
  static const _queueKey = 'masq_offline_purchase_drafts_v1';
  final FlutterSecureStorage _storage;

  OfflineDraftQueueStore({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
            );

  Future<List<OfflinePurchaseDraft>> loadDrafts() async {
    final raw = await _storage.read(key: _queueKey);
    if (raw == null || raw.isEmpty) return [];
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded
          .whereType<Map<String, dynamic>>()
          .map(OfflinePurchaseDraft.fromJson)
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> saveAll(List<OfflinePurchaseDraft> drafts) async {
    await _storage.write(
      key: _queueKey,
      value: jsonEncode(drafts.map((d) => d.toJson()).toList()),
    );
  }

  Future<List<OfflinePurchaseDraft>> enqueue(OfflinePurchaseDraft draft) async {
    final current = await loadDrafts();
    final filtered = current
        .where((item) => item.localQueueId != draft.localQueueId)
        .toList();
    final next = [draft, ...filtered];
    await saveAll(next);
    return next;
  }

  Future<List<OfflinePurchaseDraft>> remove(String localQueueId) async {
    final current = await loadDrafts();
    final next = current.where((d) => d.localQueueId != localQueueId).toList();
    await saveAll(next);
    return next;
  }
}
