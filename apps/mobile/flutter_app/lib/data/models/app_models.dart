class AuthBootstrapStatus {
  final bool needsAdminSetup;
  final bool otpConfigured;
  final bool passwordAuthEnabled;

  const AuthBootstrapStatus({
    required this.needsAdminSetup,
    required this.otpConfigured,
    required this.passwordAuthEnabled,
  });

  factory AuthBootstrapStatus.fromJson(Map<String, dynamic> json) {
    return AuthBootstrapStatus(
      needsAdminSetup: (json['needsAdminSetup'] as bool?) ?? false,
      otpConfigured: (json['otpConfigured'] as bool?) ?? false,
      passwordAuthEnabled: (json['passwordAuthEnabled'] as bool?) ?? true,
    );
  }
}

class AuthUserProfile {
  final String id;
  final String employeeCode;
  final String fullName;
  final String email;
  final String phone;
  final String branchName;
  final String maxPurchaseLimit;
  final List<String> roles;
  final List<String> permissions;

  const AuthUserProfile({
    required this.id,
    required this.employeeCode,
    required this.fullName,
    required this.email,
    required this.phone,
    required this.branchName,
    required this.maxPurchaseLimit,
    required this.roles,
    required this.permissions,
  });

  bool hasPermission(String permission) =>
      roles.contains('SUPER_ADMIN') || permissions.contains(permission);

  factory AuthUserProfile.fromJson(Map<String, dynamic> json) {
    return AuthUserProfile(
      id: (json['id'] as String?) ?? '',
      employeeCode: (json['employeeCode'] as String?) ?? '',
      fullName: (json['fullName'] as String?) ?? '',
      email: (json['email'] as String?) ?? '',
      phone: (json['phone'] as String?) ?? '',
      branchName: (json['branchName'] as String?) ?? 'Head Office',
      maxPurchaseLimit: (json['maxPurchaseLimit'] as String?) ?? '0.00',
      roles: ((json['roles'] as List<dynamic>?) ?? [])
          .map((e) => e.toString())
          .toList(),
      permissions: ((json['permissions'] as List<dynamic>?) ?? [])
          .map((e) => e.toString())
          .toList(),
    );
  }
}

class AuthSessionBundle {
  final String accessToken;
  final String refreshToken;
  final String expiresAt;
  final AuthUserProfile user;

  const AuthSessionBundle({
    required this.accessToken,
    required this.refreshToken,
    required this.expiresAt,
    required this.user,
  });

  factory AuthSessionBundle.fromJson(Map<String, dynamic> json) {
    return AuthSessionBundle(
      accessToken: (json['accessToken'] as String?) ?? '',
      refreshToken: (json['refreshToken'] as String?) ?? '',
      expiresAt: (json['expiresAt'] as String?) ?? '',
      user: AuthUserProfile.fromJson(
        (json['user'] as Map<String, dynamic>?) ?? {},
      ),
    );
  }
}

class CatalogModelItem {
  final String id;
  final String name;
  final String storageSpec;
  final String? ramSpec;

  const CatalogModelItem({
    required this.id,
    required this.name,
    required this.storageSpec,
    this.ramSpec,
  });

  factory CatalogModelItem.fromJson(Map<String, dynamic> json) {
    return CatalogModelItem(
      id: (json['id'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      storageSpec: (json['storageSpec'] as String?) ?? '',
      ramSpec: json['ramSpec'] as String?,
    );
  }
}

class CatalogBrandItem {
  final String id;
  final String name;
  final String slug;
  final List<CatalogModelItem> models;

  const CatalogBrandItem({
    required this.id,
    required this.name,
    required this.slug,
    required this.models,
  });

  factory CatalogBrandItem.fromJson(Map<String, dynamic> json) {
    return CatalogBrandItem(
      id: (json['id'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      slug: (json['slug'] as String?) ?? '',
      models: ((json['models'] as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(CatalogModelItem.fromJson)
          .toList(),
    );
  }
}

class ImeiCheckResult {
  final String normalized;
  final bool isFormatValid;
  final bool isLuhnValid;
  final String? error;
  final String disposition;
  final int matchedRecordsCount;

  const ImeiCheckResult({
    required this.normalized,
    required this.isFormatValid,
    required this.isLuhnValid,
    this.error,
    required this.disposition,
    required this.matchedRecordsCount,
  });

  factory ImeiCheckResult.fromJson(Map<String, dynamic> json) {
    return ImeiCheckResult(
      normalized: (json['normalized'] as String?) ?? '',
      isFormatValid: (json['isFormatValid'] as bool?) ?? false,
      isLuhnValid: (json['isLuhnValid'] as bool?) ?? false,
      error: json['error'] as String?,
      disposition: (json['disposition'] as String?) ?? 'CLEAR',
      matchedRecordsCount: (json['matchedRecordsCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class SellerSummaryRow {
  final String id;
  final String sellerCode;
  final String sellerType;
  final String fullName;
  final String? businessName;
  final String primaryPhone;
  final String? email;
  final String status;
  final String? city;
  final String? state;
  final String? postalCode;
  final String latestVerificationStatus;
  final int purchaseCount;

  const SellerSummaryRow({
    required this.id,
    required this.sellerCode,
    required this.sellerType,
    required this.fullName,
    this.businessName,
    required this.primaryPhone,
    this.email,
    required this.status,
    this.city,
    this.state,
    this.postalCode,
    required this.latestVerificationStatus,
    required this.purchaseCount,
  });

  factory SellerSummaryRow.fromJson(Map<String, dynamic> json) {
    return SellerSummaryRow(
      id: (json['id'] as String?) ?? '',
      sellerCode: (json['sellerCode'] as String?) ?? '',
      sellerType: (json['sellerType'] as String?) ?? 'INDIVIDUAL',
      fullName: (json['fullName'] as String?) ?? '',
      businessName: json['businessName'] as String?,
      primaryPhone: (json['primaryPhone'] as String?) ?? '',
      email: json['email'] as String?,
      status: (json['status'] as String?) ?? 'ACTIVE',
      city: json['city'] as String?,
      state: json['state'] as String?,
      postalCode: json['postalCode'] as String?,
      latestVerificationStatus:
          (json['latestVerificationStatus'] as String?) ?? 'NOT_STARTED',
      purchaseCount: (json['purchaseCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class SellerVerificationRecord {
  final String id;
  final String verificationRef;
  final String documentType;
  final String verificationProvider;
  final String maskedIdentifier;
  final bool isSandboxVerification;
  final String status;
  final String initiatedAt;

  const SellerVerificationRecord({
    required this.id,
    required this.verificationRef,
    required this.documentType,
    required this.verificationProvider,
    required this.maskedIdentifier,
    required this.isSandboxVerification,
    required this.status,
    required this.initiatedAt,
  });

  factory SellerVerificationRecord.fromJson(Map<String, dynamic> json) {
    return SellerVerificationRecord(
      id: (json['id'] as String?) ?? '',
      verificationRef: (json['verificationRef'] as String?) ?? '',
      documentType: (json['documentType'] as String?) ?? '',
      verificationProvider: (json['verificationProvider'] as String?) ?? '',
      maskedIdentifier: (json['maskedIdentifier'] as String?) ?? '',
      isSandboxVerification: (json['isSandboxVerification'] as bool?) ?? false,
      status: (json['status'] as String?) ?? 'PENDING',
      initiatedAt: (json['initiatedAt'] as String?) ?? '',
    );
  }
}

class SellerDetail {
  final String id;
  final String sellerCode;
  final String sellerType;
  final String fullName;
  final String? businessName;
  final String primaryPhone;
  final String? email;
  final String status;
  final String latestVerificationStatus;
  final String? addressLine1;
  final String? city;
  final String? state;
  final String? postalCode;
  final List<SellerVerificationRecord> verifications;

  const SellerDetail({
    required this.id,
    required this.sellerCode,
    required this.sellerType,
    required this.fullName,
    this.businessName,
    required this.primaryPhone,
    this.email,
    required this.status,
    required this.latestVerificationStatus,
    this.addressLine1,
    this.city,
    this.state,
    this.postalCode,
    required this.verifications,
  });

  factory SellerDetail.fromJson(Map<String, dynamic> json) {
    final addrs = ((json['addresses'] as List<dynamic>?) ?? [])
        .whereType<Map<String, dynamic>>()
        .toList();
    final primaryAddr = addrs.isNotEmpty ? addrs.first : null;
    return SellerDetail(
      id: (json['id'] as String?) ?? '',
      sellerCode: (json['sellerCode'] as String?) ?? '',
      sellerType: (json['sellerType'] as String?) ?? 'INDIVIDUAL',
      fullName: (json['fullName'] as String?) ?? '',
      businessName: json['businessName'] as String?,
      primaryPhone: (json['primaryPhone'] as String?) ?? '',
      email: json['email'] as String?,
      status: (json['status'] as String?) ?? 'ACTIVE',
      latestVerificationStatus:
          (json['latestVerificationStatus'] as String?) ?? 'NOT_STARTED',
      addressLine1: primaryAddr?['line1'] as String?,
      city: primaryAddr?['city'] as String?,
      state: primaryAddr?['state'] as String?,
      postalCode: primaryAddr?['postalCode'] as String?,
      verifications: ((json['verifications'] as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(SellerVerificationRecord.fromJson)
          .toList(),
    );
  }
}

class PurchaseSummaryRow {
  final String id;
  final String transactionNumber;
  final String status;
  final String sellerId;
  final String sellerName;
  final String sellerCode;
  final int deviceCount;
  final String totalAmount;
  final String paymentMethod;
  final String verificationStatus;
  final String termsAcceptedStatus;
  final String? latestReceiptNumber;
  final String purchasedAt;

  const PurchaseSummaryRow({
    required this.id,
    required this.transactionNumber,
    required this.status,
    required this.sellerId,
    required this.sellerName,
    required this.sellerCode,
    required this.deviceCount,
    required this.totalAmount,
    required this.paymentMethod,
    required this.verificationStatus,
    required this.termsAcceptedStatus,
    this.latestReceiptNumber,
    required this.purchasedAt,
  });

  factory PurchaseSummaryRow.fromJson(Map<String, dynamic> json) {
    return PurchaseSummaryRow(
      id: (json['id'] as String?) ?? '',
      transactionNumber: (json['transactionNumber'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'DRAFT',
      sellerId: (json['sellerId'] as String?) ?? '',
      sellerName: (json['sellerName'] as String?) ?? '',
      sellerCode: (json['sellerCode'] as String?) ?? '',
      deviceCount: (json['deviceCount'] as num?)?.toInt() ?? 0,
      totalAmount: (json['totalAmount'] as String?) ?? '0.00',
      paymentMethod: (json['paymentMethod'] as String?) ?? 'CASH',
      verificationStatus: (json['verificationStatus'] as String?) ?? '',
      termsAcceptedStatus: (json['termsAcceptedStatus'] as String?) ?? '',
      latestReceiptNumber: json['latestReceiptNumber'] as String?,
      purchasedAt: (json['purchasedAt'] as String?) ?? '',
    );
  }
}

class EmployeeDashboardSummary {
  final int todaysPurchases;
  final String todaysPurchaseValue;
  final int pendingTasks;
  final int pendingApprovals;
  final int pendingVerifications;
  final int draftCount;
  final int completedTransactions;
  final int unreadNotifications;
  final List<PurchaseSummaryRow> recentPurchases;

  const EmployeeDashboardSummary({
    required this.todaysPurchases,
    required this.todaysPurchaseValue,
    required this.pendingTasks,
    required this.pendingApprovals,
    required this.pendingVerifications,
    required this.draftCount,
    required this.completedTransactions,
    required this.unreadNotifications,
    required this.recentPurchases,
  });

  factory EmployeeDashboardSummary.fromJson(Map<String, dynamic> json) {
    return EmployeeDashboardSummary(
      todaysPurchases: (json['todaysPurchases'] as num?)?.toInt() ?? 0,
      todaysPurchaseValue: (json['todaysPurchaseValue'] as String?) ?? '0.00',
      pendingTasks: (json['pendingTasks'] as num?)?.toInt() ?? 0,
      pendingApprovals: (json['pendingApprovals'] as num?)?.toInt() ?? 0,
      pendingVerifications:
          (json['pendingVerifications'] as num?)?.toInt() ?? 0,
      draftCount: (json['draftCount'] as num?)?.toInt() ?? 0,
      completedTransactions:
          (json['completedTransactions'] as num?)?.toInt() ?? 0,
      unreadNotifications:
          (json['unreadNotifications'] as num?)?.toInt() ?? 0,
      recentPurchases: ((json['recentPurchases'] as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(PurchaseSummaryRow.fromJson)
          .toList(),
    );
  }
}

class TermsVersionModel {
  final String id;
  final String versionCode;
  final String title;
  final String content;
  final String contentHash;
  final bool requiresSellerSignature;

  const TermsVersionModel({
    required this.id,
    required this.versionCode,
    required this.title,
    required this.content,
    required this.contentHash,
    required this.requiresSellerSignature,
  });

  factory TermsVersionModel.fromJson(Map<String, dynamic> json) {
    return TermsVersionModel(
      id: (json['id'] as String?) ?? '',
      versionCode: (json['versionCode'] as String?) ?? 'v1.0',
      title: (json['title'] as String?) ?? 'Purchase Agreement',
      content: (json['content'] as String?) ?? '',
      contentHash: (json['contentHash'] as String?) ?? '',
      requiresSellerSignature:
          (json['requiresSellerSignature'] as bool?) ?? true,
    );
  }
}

class UploadedDocumentModel {
  final String id;
  final String referenceNumber;
  final String originalName;
  final String contentUrl;

  const UploadedDocumentModel({
    required this.id,
    required this.referenceNumber,
    required this.originalName,
    required this.contentUrl,
  });

  factory UploadedDocumentModel.fromJson(Map<String, dynamic> json) {
    return UploadedDocumentModel(
      id: (json['id'] as String?) ?? '',
      referenceNumber: (json['referenceNumber'] as String?) ?? '',
      originalName: (json['originalName'] as String?) ?? '',
      contentUrl: (json['contentUrl'] as String?) ?? '',
    );
  }
}

class ReceiptSummaryModel {
  final String id;
  final String receiptNumber;
  final String verificationCode;
  final String status;
  final String contentUrl;
  final String generatedAt;

  const ReceiptSummaryModel({
    required this.id,
    required this.receiptNumber,
    required this.verificationCode,
    required this.status,
    required this.contentUrl,
    required this.generatedAt,
  });

  factory ReceiptSummaryModel.fromJson(Map<String, dynamic> json) {
    return ReceiptSummaryModel(
      id: (json['id'] as String?) ?? '',
      receiptNumber: (json['receiptNumber'] as String?) ?? '',
      verificationCode: (json['verificationCode'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'ISSUED',
      contentUrl: (json['contentUrl'] as String?) ?? '',
      generatedAt: (json['generatedAt'] as String?) ?? '',
    );
  }
}

class PurchaseDeviceDetailItem {
  final String deviceId;
  final String deviceCode;
  final String brandName;
  final String modelName;
  final String storageSpec;
  final String? color;
  final String? serialNumber;
  final String conditionGrade;
  final String agreedUnitPrice;
  final List<String> imeis;

  const PurchaseDeviceDetailItem({
    required this.deviceId,
    required this.deviceCode,
    required this.brandName,
    required this.modelName,
    required this.storageSpec,
    this.color,
    this.serialNumber,
    required this.conditionGrade,
    required this.agreedUnitPrice,
    required this.imeis,
  });

  factory PurchaseDeviceDetailItem.fromJson(Map<String, dynamic> json) {
    final dev = (json['device'] as Map<String, dynamic>?) ?? {};
    final brand = (dev['brand'] as Map<String, dynamic>?) ?? {};
    final model = (dev['model'] as Map<String, dynamic>?) ?? {};
    final imeiList = ((dev['imeis'] as List<dynamic>?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map((i) => (i['imeiNumber'] as String?) ?? '')
        .where((s) => s.isNotEmpty)
        .toList();
    return PurchaseDeviceDetailItem(
      deviceId: (dev['id'] as String?) ?? '',
      deviceCode: (dev['deviceCode'] as String?) ?? '',
      brandName: (brand['name'] as String?) ?? '',
      modelName: (model['name'] as String?) ?? '',
      storageSpec: (model['storageSpec'] as String?) ?? '',
      color: dev['color'] as String?,
      serialNumber: dev['serialNumber'] as String?,
      conditionGrade: (dev['conditionGrade'] as String?) ?? '',
      agreedUnitPrice: (json['agreedUnitPrice'] as String?) ?? '0.00',
      imeis: imeiList,
    );
  }
}

class PurchaseDetailModel {
  final String id;
  final String transactionNumber;
  final String status;
  final String sellerId;
  final String sellerName;
  final String sellerCode;
  final String paymentMethod;
  final String? paymentReference;
  final String subtotalAmount;
  final String adjustmentAmount;
  final String totalAmount;
  final String purchasedAt;
  final List<PurchaseDeviceDetailItem> items;
  final List<ReceiptSummaryModel> receipts;

  const PurchaseDetailModel({
    required this.id,
    required this.transactionNumber,
    required this.status,
    required this.sellerId,
    required this.sellerName,
    required this.sellerCode,
    required this.paymentMethod,
    this.paymentReference,
    required this.subtotalAmount,
    required this.adjustmentAmount,
    required this.totalAmount,
    required this.purchasedAt,
    required this.items,
    required this.receipts,
  });

  factory PurchaseDetailModel.fromJson(Map<String, dynamic> json) {
    final seller = (json['seller'] as Map<String, dynamic>?) ?? {};
    return PurchaseDetailModel(
      id: (json['id'] as String?) ?? '',
      transactionNumber: (json['transactionNumber'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'DRAFT',
      sellerId: (seller['id'] as String?) ?? (json['sellerId'] as String? ?? ''),
      sellerName: (seller['fullName'] as String?) ?? '',
      sellerCode: (seller['sellerCode'] as String?) ?? '',
      paymentMethod: (json['paymentMethod'] as String?) ?? 'CASH',
      paymentReference: json['paymentReference'] as String?,
      subtotalAmount: (json['subtotalAmount'] as String?) ?? '0.00',
      adjustmentAmount: (json['adjustmentAmount'] as String?) ?? '0.00',
      totalAmount: (json['totalAmount'] as String?) ?? '0.00',
      purchasedAt: (json['purchasedAt'] as String?) ?? '',
      items: ((json['items'] as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(PurchaseDeviceDetailItem.fromJson)
          .toList(),
      receipts: ((json['receipts'] as List<dynamic>?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map(ReceiptSummaryModel.fromJson)
          .toList(),
    );
  }
}

class DeliveryChallanModel {
  final String id;
  final String challanNumber;
  final String verificationCode;
  final String status;
  final String contentUrl;

  const DeliveryChallanModel({
    required this.id,
    required this.challanNumber,
    required this.verificationCode,
    required this.status,
    required this.contentUrl,
  });

  factory DeliveryChallanModel.fromJson(Map<String, dynamic> json) {
    return DeliveryChallanModel(
      id: (json['id'] as String?) ?? '',
      challanNumber: (json['challanNumber'] as String?) ?? '',
      verificationCode: (json['verificationCode'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'DRAFT',
      contentUrl: (json['contentUrl'] as String?) ?? '',
    );
  }
}

class AppNotificationModel {
  final String id;
  final String category;
  final String title;
  final String message;
  final bool isRead;
  final String createdAt;

  const AppNotificationModel({
    required this.id,
    required this.category,
    required this.title,
    required this.message,
    required this.isRead,
    required this.createdAt,
  });

  factory AppNotificationModel.fromJson(Map<String, dynamic> json) {
    return AppNotificationModel(
      id: (json['id'] as String?) ?? '',
      category: (json['category'] as String?) ?? 'SYSTEM',
      title: (json['title'] as String?) ?? '',
      message: (json['message'] as String?) ?? '',
      isRead: (json['isRead'] as bool?) ?? false,
      createdAt: (json['createdAt'] as String?) ?? '',
    );
  }
}
