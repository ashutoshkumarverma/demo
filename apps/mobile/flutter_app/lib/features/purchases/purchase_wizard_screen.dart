import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:printing/printing.dart';
import 'package:signature/signature.dart';
import 'package:uuid/uuid.dart';
import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/dio_client.dart';
import '../../core/image_compression_service.dart';
import '../../core/luhn_validator.dart';
import '../../core/offline_draft_queue.dart';
import '../../core/permission_service.dart';
import '../../data/models/app_models.dart';

const List<String> _wizardStepTitles = [
  '1. Seller Selection',
  '2. Seller Reg / KYC',
  '3. Device Details',
  '4. IMEI Scanning',
  '5. Product Photos',
  '6. Purchase Amount',
  '7. Terms & Acceptance',
  '8. Review',
  '9. Submission',
  '10. Receipt',
];

class NewPurchaseWizardScreen extends ConsumerStatefulWidget {
  const NewPurchaseWizardScreen({super.key});

  @override
  ConsumerState<NewPurchaseWizardScreen> createState() =>
      _NewPurchaseWizardScreenState();
}

class _NewPurchaseWizardScreenState
    extends ConsumerState<NewPurchaseWizardScreen> {
  List<SellerSummaryRow> _sellers = [];
  List<CatalogBrandItem> _brands = [];
  TermsVersionModel? _terms;
  bool _loadingMeta = true;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadReferenceData();
  }

  Future<void> _loadReferenceData() async {
    setState(() => _loadingMeta = true);
    try {
      final results = await Future.wait([
        ref.read(sellersRepositoryProvider).listSellers(),
        ref.read(purchasesRepositoryProvider).fetchCatalogBrands(),
        ref.read(purchasesRepositoryProvider).fetchActiveTerms(),
      ]);
      if (mounted) {
        setState(() {
          _sellers = results[0] as List<SellerSummaryRow>;
          _brands = results[1] as List<CatalogBrandItem>;
          _terms = results[2] as TermsVersionModel;
          _loadingMeta = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _loadingMeta = false;
        });
      }
    }
  }

  String? _validateStep(int step, PurchaseWizardState wizard) {
    switch (step) {
      case 0:
        if (wizard.selectedSeller == null) {
          return 'Select an existing seller before continuing.';
        }
        return null;
      case 2:
        if (wizard.devices.isEmpty) {
          return 'Add at least one mobile device before continuing.';
        }
        return null;
      case 3:
        for (final d in wizard.devices) {
          final check = ImeiLuhnValidator.validate(d.imei1);
          if (!check.isFormatValid || !check.isLuhnValid) {
            return 'Enter a valid 15-digit Luhn IMEI-1 for ${d.brandName} ${d.modelName}.';
          }
        }
        return null;
      case 5:
        if (wizard.devices.any((d) => d.agreedUnitPrice <= 0)) {
          return 'Enter a positive agreed purchase price for every device.';
        }
        return null;
      case 6:
        if (!wizard.sellerReviewedCompleteText) {
          return 'Seller must personally review and accept the full agreement.';
        }
        if ((_terms?.requiresSellerSignature ?? true) &&
            (wizard.sellerSignatureBase64 == null ||
                wizard.sellerSignatureBase64!.isEmpty)) {
          return 'Seller handwritten digital signature is required.';
        }
        return null;
      case 7:
        if (!wizard.declarationConfirmed) {
          return 'Confirm employee verification declaration before submission.';
        }
        return null;
      default:
        return null;
    }
  }

  Future<void> _submitOnline(String submitMode) async {
    final wizard = ref.read(purchaseWizardProvider);
    if (wizard.selectedSeller == null) return;
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final resolvedDevices = <Map<String, dynamic>>[];
      for (final dev in wizard.devices) {
        final uploadedImages = <Map<String, dynamic>>[];
        for (final photo in dev.photos) {
          if (photo.uploadedFileId != null &&
              photo.uploadedFileId!.isNotEmpty) {
            uploadedImages
                .add({'fileId': photo.uploadedFileId, 'slot': photo.slot});
          } else if (photo.localBase64 != null) {
            final up =
                await ref.read(purchasesRepositoryProvider).uploadDevicePhoto(
                      fileName: photo.fileName,
                      mimeType: photo.mimeType,
                      base64Data: photo.localBase64!,
                    );
            uploadedImages.add({'fileId': up.id, 'slot': photo.slot});
          }
        }

        resolvedDevices.add({
          'brandId': dev.brandId,
          'modelId': dev.modelId,
          if (dev.color.isNotEmpty) 'color': dev.color,
          if (dev.serialNumber.isNotEmpty) 'serialNumber': dev.serialNumber,
          'conditionGrade': dev.conditionGrade,
          'functionalChecks': {
            'screenOk': dev.screenOk,
            'batteryOk': dev.batteryOk,
            'cameraOk': dev.cameraOk,
            'accountLockCleared': dev.accountLockCleared,
          },
          'imei1': dev.imei1,
          if (dev.imei2.isNotEmpty) 'imei2': dev.imei2,
          'agreedUnitPrice': dev.agreedUnitPrice,
          'images': uploadedImages,
        });
      }

      final detail = await ref.read(purchasesRepositoryProvider).createPurchase({
        'idempotencyKey': wizard.idempotencyKey,
        'sellerId': wizard.selectedSeller!.id,
        'paymentMethod': wizard.paymentMethod,
        if (wizard.paymentReference.isNotEmpty)
          'paymentReference': wizard.paymentReference,
        'adjustmentAmount': wizard.adjustmentAmount,
        if (wizard.adjustmentReason.isNotEmpty)
          'adjustmentReason': wizard.adjustmentReason,
        if (wizard.remarks.isNotEmpty) 'remarks': wizard.remarks,
        'declarationConfirmed': wizard.declarationConfirmed,
        'termsAccepted': wizard.sellerReviewedCompleteText,
        'sellerReviewedCompleteText': wizard.sellerReviewedCompleteText,
        'acceptedByName': wizard.acceptedByName.isNotEmpty
            ? wizard.acceptedByName
            : wizard.selectedSeller!.fullName,
        if (wizard.employeeConfirmationNote.isNotEmpty)
          'employeeConfirmationNote': wizard.employeeConfirmationNote,
        if (wizard.sellerSignatureBase64 != null)
          'sellerSignatureBase64': wizard.sellerSignatureBase64,
        'submitMode': submitMode,
        'devices': resolvedDevices,
      });

      ReceiptSummaryModel? receipt;
      if (detail.status == 'COMPLETED') {
        receipt = await ref
            .read(purchasesRepositoryProvider)
            .issueOrFetchReceipt(detail.id);
      }

      ref
          .read(purchaseWizardProvider.notifier)
          .markSubmitted(detail, receipt: receipt);
    } on ApiException catch (e) {
      if (e.isNetworkError) {
        await _queueOffline(submitMode);
      } else {
        setState(() => _error = e.message);
      }
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _queueOffline(String submitMode) async {
    final wizard = ref.read(purchaseWizardProvider);
    if (wizard.selectedSeller == null) return;
    final draft = OfflinePurchaseDraft(
      localQueueId: 'off_${const Uuid().v4()}',
      idempotencyKey: wizard.idempotencyKey,
      sellerId: wizard.selectedSeller!.id,
      sellerName: wizard.selectedSeller!.fullName,
      paymentMethod: wizard.paymentMethod,
      paymentReference:
          wizard.paymentReference.isEmpty ? null : wizard.paymentReference,
      adjustmentAmount: wizard.adjustmentAmount,
      adjustmentReason:
          wizard.adjustmentReason.isEmpty ? null : wizard.adjustmentReason,
      remarks: wizard.remarks.isEmpty ? null : wizard.remarks,
      declarationConfirmed: wizard.declarationConfirmed,
      termsAccepted: wizard.sellerReviewedCompleteText,
      sellerReviewedCompleteText: wizard.sellerReviewedCompleteText,
      acceptedByName: wizard.acceptedByName.isNotEmpty
          ? wizard.acceptedByName
          : wizard.selectedSeller!.fullName,
      employeeConfirmationNote: wizard.employeeConfirmationNote.isEmpty
          ? null
          : wizard.employeeConfirmationNote,
      sellerSignatureBase64: wizard.sellerSignatureBase64,
      submitMode: submitMode,
      totalAmount: wizard.totalAmount,
      createdAtIso: DateTime.now().toUtc().toIso8601String(),
      devices: wizard.devices
          .map(
            (d) => {
              'brandId': d.brandId,
              'modelId': d.modelId,
              if (d.color.isNotEmpty) 'color': d.color,
              if (d.serialNumber.isNotEmpty) 'serialNumber': d.serialNumber,
              'conditionGrade': d.conditionGrade,
              'functionalChecks': {
                'screenOk': d.screenOk,
                'batteryOk': d.batteryOk,
                'cameraOk': d.cameraOk,
                'accountLockCleared': d.accountLockCleared,
              },
              'imei1': d.imei1,
              if (d.imei2.isNotEmpty) 'imei2': d.imei2,
              'agreedUnitPrice': d.agreedUnitPrice,
              'queuedPhotos': d.photos.map((p) => p.toJson()).toList(),
            },
          )
          .toList(),
    );

    await ref.read(offlineDraftQueueProvider.notifier).queueDraft(draft);
    ref.read(purchaseWizardProvider.notifier).markQueuedOffline();
  }

  @override
  Widget build(BuildContext context) {
    final wizard = ref.watch(purchaseWizardProvider);
    final step = wizard.currentStep;
    final user = ref.watch(authControllerProvider).user;

    return Scaffold(
      appBar: AppBar(
        title: Text(_wizardStepTitles[step]),
      ),
      body: SafeArea(
        child: Column(
          children: [
            LinearProgressIndicator(
              value: (step + 1) / 10,
              minHeight: 5,
              backgroundColor: MasqTheme.slate200,
              color: MasqTheme.amber600,
            ),
            if (_error != null)
              Container(
                width: double.infinity,
                color: const Color(0xFFFEF2F2),
                padding: const EdgeInsets.all(12),
                child: Text(
                  _error!,
                  style: const TextStyle(color: MasqTheme.red600, fontSize: 13),
                ),
              ),
            Expanded(
              child: _loadingMeta
                  ? const Center(child: CircularProgressIndicator())
                  : SingleChildScrollView(
                      padding: const EdgeInsets.all(16),
                      child: _buildStepBody(
                        step,
                        wizard,
                        user?.hasPermission('purchases:adjust') ?? false,
                      ),
                    ),
            ),
            if (step < 8)
              Container(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
                decoration: const BoxDecoration(
                  color: Colors.white,
                  border: Border(top: BorderSide(color: MasqTheme.slate200)),
                ),
                child: Row(
                  children: [
                    if (step > 0)
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            setState(() => _error = null);
                            ref
                                .read(purchaseWizardProvider.notifier)
                                .goToStep(step - 1);
                          },
                          child: const Text('Back'),
                        ),
                      ),
                    if (step > 0) const SizedBox(width: 10),
                    Expanded(
                      flex: 2,
                      child: FilledButton(
                        onPressed: () {
                          final msg = _validateStep(step, wizard);
                          if (msg != null) {
                            setState(() => _error = msg);
                            return;
                          }
                          setState(() => _error = null);
                          ref
                              .read(purchaseWizardProvider.notifier)
                              .goToStep(step + 1);
                        },
                        child: Text(
                          step == 7 ? 'Proceed to Submit' : 'Next Step',
                        ),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildStepBody(
    int step,
    PurchaseWizardState wizard,
    bool canAdjust,
  ) {
    switch (step) {
      case 0:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            OutlinedButton.icon(
              onPressed: () async {
                await context.push('/sellers/new');
                await _loadReferenceData();
              },
              icon: const Icon(Icons.person_add_alt_1),
              label: const Text('Register New Seller'),
            ),
            const SizedBox(height: 12),
            ..._sellers.map(
              (s) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Card(
                  color: wizard.selectedSeller?.id == s.id
                      ? const Color(0xFFF1F5F9)
                      : Colors.white,
                  child: ListTile(
                    onTap: () => ref
                        .read(purchaseWizardProvider.notifier)
                        .selectSeller(s),
                    leading: Radio<String>(
                      value: s.id,
                      groupValue: wizard.selectedSeller?.id,
                      onChanged: (_) => ref
                          .read(purchaseWizardProvider.notifier)
                          .selectSeller(s),
                    ),
                    title: Text(
                      s.fullName,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      '${s.sellerCode} · KYC ${s.latestVerificationStatus}',
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      case 1:
        final s = wizard.selectedSeller;
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  s?.fullName ?? 'No seller selected',
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'KYC Status: ${s?.latestVerificationStatus ?? 'UNKNOWN'}',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: s?.latestVerificationStatus == 'VERIFIED'
                        ? MasqTheme.emerald600
                        : MasqTheme.amber600,
                  ),
                ),
                const SizedBox(height: 12),
                if (s != null)
                  OutlinedButton.icon(
                    onPressed: () async {
                      await context.push('/sellers/${s.id}/kyc');
                      await _loadReferenceData();
                    },
                    icon: const Icon(Icons.verified_user_outlined),
                    label: const Text('Open KYC Verification Screen'),
                  ),
              ],
            ),
          ),
        );
      case 2:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            OutlinedButton.icon(
              onPressed: () => _openDeviceSheet(null),
              icon: const Icon(Icons.add),
              label: const Text('Add Mobile Device'),
            ),
            const SizedBox(height: 12),
            if (wizard.devices.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('No devices added yet. Tap Add Mobile Device.'),
                ),
              )
            else
              ...wizard.devices.map(
                (d) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Card(
                    child: ListTile(
                      onTap: () => _openDeviceSheet(d),
                      title: Text('${d.brandName} ${d.modelName}'),
                      subtitle: Text('${d.conditionGrade} · ${d.color}'),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () => ref
                            .read(purchaseWizardProvider.notifier)
                            .removeDevice(d.key),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        );
      case 3:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: wizard.devices
              .map(
                (d) => Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            '${d.brandName} ${d.modelName}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 8),
                          TextFormField(
                            initialValue: d.imei1,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                              labelText: 'IMEI-1 (15 digits) *',
                              suffixIcon: IconButton(
                                icon: const Icon(Icons.qr_code_scanner),
                                onPressed: () async {
                                  final scanned = await Navigator.of(context)
                                      .push<String>(
                                    MaterialPageRoute(
                                      builder: (_) => const ImeiScannerScreen(),
                                    ),
                                  );
                                  if (scanned != null && scanned.isNotEmpty) {
                                    ref
                                        .read(purchaseWizardProvider.notifier)
                                        .upsertDevice(
                                          d.copyWith(imei1: scanned),
                                        );
                                  }
                                },
                              ),
                            ),
                            onChanged: (val) => ref
                                .read(purchaseWizardProvider.notifier)
                                .upsertDevice(d.copyWith(imei1: val)),
                          ),
                          const SizedBox(height: 8),
                          TextFormField(
                            initialValue: d.imei2,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(
                              labelText: 'IMEI-2 (optional)',
                            ),
                            onChanged: (val) => ref
                                .read(purchaseWizardProvider.notifier)
                                .upsertDevice(d.copyWith(imei2: val)),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              )
              .toList(),
        );
      case 4:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: wizard.devices
              .map(
                (d) => Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            '${d.brandName} ${d.modelName} (${d.photos.length} photos)',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton.icon(
                            onPressed: () async {
                              final captured = await Navigator.of(context)
                                  .push<OfflineQueuedDevicePhoto>(
                                MaterialPageRoute(
                                  builder: (_) => const CameraCaptureScreen(),
                                ),
                              );
                              if (captured != null) {
                                ref
                                    .read(purchaseWizardProvider.notifier)
                                    .upsertDevice(
                                      d.copyWith(
                                        photos: [...d.photos, captured],
                                      ),
                                    );
                              }
                            },
                            icon: const Icon(Icons.camera_alt_outlined),
                            label: const Text('Capture & Compress Photo'),
                          ),
                          if (d.photos.isNotEmpty) ...[
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: d.photos
                                  .map(
                                    (p) => ActionChip(
                                      label: Text(p.slot),
                                      onPressed: () =>
                                          Navigator.of(context).push(
                                        MaterialPageRoute(
                                          builder: (_) =>
                                              ImagePreviewScreen(photo: p),
                                        ),
                                      ),
                                    ),
                                  )
                                  .toList(),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              )
              .toList(),
        );
      case 5:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ...wizard.devices.map(
              (d) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: TextFormField(
                  initialValue:
                      d.agreedUnitPrice > 0 ? d.agreedUnitPrice.toString() : '',
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(
                    labelText: '${d.brandName} ${d.modelName} Price (INR) *',
                  ),
                  onChanged: (v) => ref
                      .read(purchaseWizardProvider.notifier)
                      .upsertDevice(
                        d.copyWith(agreedUnitPrice: double.tryParse(v) ?? 0),
                      ),
                ),
              ),
            ),
            DropdownButtonFormField<String>(
              value: wizard.paymentMethod,
              decoration: const InputDecoration(labelText: 'Payment Method'),
              items: const [
                DropdownMenuItem(value: 'CASH', child: Text('Cash Payout')),
                DropdownMenuItem(value: 'UPI', child: Text('UPI Transfer')),
                DropdownMenuItem(
                  value: 'BANK_TRANSFER',
                  child: Text('Bank Transfer'),
                ),
                DropdownMenuItem(value: 'CHEQUE', child: Text('Cheque')),
              ],
              onChanged: (v) => ref
                  .read(purchaseWizardProvider.notifier)
                  .updatePayment(paymentMethod: v),
            ),
            const SizedBox(height: 10),
            TextFormField(
              initialValue: wizard.paymentReference,
              decoration: const InputDecoration(
                labelText: 'Payment / UTR Reference',
              ),
              onChanged: (v) => ref
                  .read(purchaseWizardProvider.notifier)
                  .updatePayment(paymentReference: v),
            ),
            if (canAdjust) ...[
              const SizedBox(height: 10),
              TextFormField(
                initialValue: wizard.adjustmentAmount.toString(),
                keyboardType:
                    const TextInputType.numberWithOptions(signed: true),
                decoration: const InputDecoration(
                  labelText: 'Authorised Adjustment (+/- INR)',
                ),
                onChanged: (v) => ref
                    .read(purchaseWizardProvider.notifier)
                    .updatePayment(adjustmentAmount: double.tryParse(v) ?? 0),
              ),
            ],
            const SizedBox(height: 14),
            Card(
              color: const Color(0xFFF1F5F9),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Net Payable Total',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                    Text(
                      'INR ${wizard.totalAmount.toStringAsFixed(2)}',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        );
      case 6:
        return TermsAndConditionsScreen(terms: _terms);
      case 7:
        return PurchaseReviewScreen(wizard: wizard);
      case 8:
        return PurchaseConfirmationScreen(
          wizard: wizard,
          submitting: _submitting,
          onSubmitServer: () => _submitOnline('SUBMIT'),
          onSaveDraft: () => _submitOnline('SAVE_DRAFT'),
          onQueueOffline: () => _queueOffline('SUBMIT'),
        );
      case 9:
        return ReceiptPreviewScreen(
          purchaseId: wizard.submittedPurchase?.id ?? '',
          initialReceipt: wizard.issuedReceipt,
        );
      default:
        return const SizedBox.shrink();
    }
  }

  Future<void> _openDeviceSheet(WizardDeviceDraft? existing) async {
    final result = await showModalBottomSheet<WizardDeviceDraft>(
      context: context,
      isScrollControlled: true,
      builder: (_) => DeviceDetailsFormSheet(
        brands: _brands,
        initial: existing,
      ),
    );
    if (result != null) {
      ref.read(purchaseWizardProvider.notifier).upsertDevice(result);
    }
  }
}

class DeviceDetailsFormSheet extends StatefulWidget {
  final List<CatalogBrandItem> brands;
  final WizardDeviceDraft? initial;

  const DeviceDetailsFormSheet({
    super.key,
    required this.brands,
    this.initial,
  });

  @override
  State<DeviceDetailsFormSheet> createState() => _DeviceDetailsFormSheetState();
}

class _DeviceDetailsFormSheetState extends State<DeviceDetailsFormSheet> {
  late String _brandId;
  late String _modelId;
  final _colorCtrl = TextEditingController();
  final _serialCtrl = TextEditingController();
  String _condition = 'GRADE_B_GOOD';

  @override
  void initState() {
    super.initState();
    final init = widget.initial;
    final firstBrand =
        widget.brands.isNotEmpty ? widget.brands.first : null;
    _brandId = init?.brandId ?? firstBrand?.id ?? '';
    final brandObj = widget.brands.firstWhere(
      (b) => b.id == _brandId,
      orElse: () =>
          firstBrand ??
          const CatalogBrandItem(id: '', name: '', slug: '', models: []),
    );
    _modelId = init?.modelId ??
        (brandObj.models.isNotEmpty ? brandObj.models.first.id : '');
    _colorCtrl.text = init?.color ?? '';
    _serialCtrl.text = init?.serialNumber ?? '';
    _condition = init?.conditionGrade ?? 'GRADE_B_GOOD';
  }

  @override
  void dispose() {
    _colorCtrl.dispose();
    _serialCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final selectedBrand = widget.brands.firstWhere(
      (b) => b.id == _brandId,
      orElse: () =>
          const CatalogBrandItem(id: '', name: '', slug: '', models: []),
    );
    final selectedModel = selectedBrand.models.firstWhere(
      (m) => m.id == _modelId,
      orElse: () => const CatalogModelItem(id: '', name: '', storageSpec: ''),
    );

    return Padding(
      padding: EdgeInsets.fromLTRB(
        16,
        16,
        16,
        MediaQuery.of(context).viewInsets.bottom + 16,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Device Specifications',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _brandId.isEmpty ? null : _brandId,
              decoration: const InputDecoration(labelText: 'Brand'),
              items: widget.brands
                  .map(
                    (b) => DropdownMenuItem(value: b.id, child: Text(b.name)),
                  )
                  .toList(),
              onChanged: (v) {
                final b = widget.brands.firstWhere((item) => item.id == v);
                setState(() {
                  _brandId = b.id;
                  _modelId = b.models.isNotEmpty ? b.models.first.id : '';
                });
              },
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              value: _modelId.isEmpty ? null : _modelId,
              decoration: const InputDecoration(labelText: 'Model & Storage'),
              items: selectedBrand.models
                  .map(
                    (m) => DropdownMenuItem(
                      value: m.id,
                      child: Text('${m.name} (${m.storageSpec})'),
                    ),
                  )
                  .toList(),
              onChanged: (v) => setState(() => _modelId = v ?? ''),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _colorCtrl,
              decoration: const InputDecoration(labelText: 'Color'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _serialCtrl,
              decoration: const InputDecoration(labelText: 'Serial Number'),
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              value: _condition,
              decoration: const InputDecoration(labelText: 'Condition Grade'),
              items: const [
                DropdownMenuItem(value: 'GRADE_A_MINT', child: Text('Grade A')),
                DropdownMenuItem(value: 'GRADE_B_GOOD', child: Text('Grade B')),
                DropdownMenuItem(value: 'GRADE_C_FAIR', child: Text('Grade C')),
                DropdownMenuItem(
                  value: 'GRADE_D_DAMAGED',
                  child: Text('Grade D'),
                ),
              ],
              onChanged: (v) => setState(() => _condition = v ?? 'GRADE_B_GOOD'),
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: () {
                final draft = (widget.initial ??
                        WizardDeviceDraft(
                          key: const Uuid().v4(),
                          brandId: _brandId,
                          modelId: _modelId,
                          brandName: selectedBrand.name,
                          modelName: selectedModel.name,
                        ))
                    .copyWith(
                  brandId: _brandId,
                  modelId: _modelId,
                  brandName: selectedBrand.name,
                  modelName: selectedModel.name,
                  color: _colorCtrl.text.trim(),
                  serialNumber: _serialCtrl.text.trim(),
                  conditionGrade: _condition,
                );
                Navigator.of(context).pop(draft);
              },
              child: const Text('Save Device'),
            ),
          ],
        ),
      ),
    );
  }
}

class ImeiScannerScreen extends StatefulWidget {
  const ImeiScannerScreen({super.key});

  @override
  State<ImeiScannerScreen> createState() => _ImeiScannerScreenState();
}

class _ImeiScannerScreenState extends State<ImeiScannerScreen> {
  final _picker = ImagePicker();
  bool _hasPermission = false;
  String? _statusMsg;

  @override
  void initState() {
    super.initState();
    _checkPerm();
  }

  Future<void> _checkPerm() async {
    final granted = await PermissionService.ensureCameraPermission();
    if (mounted) setState(() => _hasPermission = granted);
  }

  Future<void> _runOcrFromCamera() async {
    final picked = await _picker.pickImage(source: ImageSource.camera);
    if (picked == null) return;
    final recognizer = TextRecognizer(script: TextRecognitionScript.latin);
    try {
      final recognized =
          await recognizer.processImage(InputImage.fromFilePath(picked.path));
      final candidates =
          ImeiLuhnValidator.extractImeiCandidatesFromOcr(recognized.text);
      if (candidates.isNotEmpty && mounted) {
        Navigator.of(context).pop(candidates.first);
      } else if (mounted) {
        setState(() => _statusMsg = 'No 15-digit IMEI detected in OCR text.');
      }
    } finally {
      await recognizer.close();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('IMEI Barcode & OCR Scanner')),
      body: Column(
        children: [
          if (_hasPermission)
            Expanded(
              child: MobileScanner(
                onDetect: (capture) {
                  for (final barcode in capture.barcodes) {
                    final raw = barcode.rawValue ?? '';
                    final candidates =
                        ImeiLuhnValidator.extractImeiCandidatesFromOcr(raw);
                    if (candidates.isNotEmpty) {
                      Navigator.of(context).pop(candidates.first);
                      return;
                    }
                  }
                },
              ),
            )
          else
            const Expanded(
              child: Center(
                child: Text('Camera permission required for live barcode scan.'),
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_statusMsg != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(_statusMsg!),
                  ),
                FilledButton.icon(
                  onPressed: _runOcrFromCamera,
                  icon: const Icon(Icons.document_scanner_outlined),
                  label: const Text('Capture Label & Extract via OCR'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class CameraCaptureScreen extends ConsumerStatefulWidget {
  const CameraCaptureScreen({super.key});

  @override
  ConsumerState<CameraCaptureScreen> createState() =>
      _CameraCaptureScreenState();
}

class _CameraCaptureScreenState extends ConsumerState<CameraCaptureScreen> {
  final _picker = ImagePicker();
  String _slot = 'FRONT_SCREEN';
  bool _processing = false;

  Future<void> _capture() async {
    final ok = await PermissionService.ensureCameraPermission();
    if (!ok) return;
    final picked = await _picker.pickImage(source: ImageSource.camera);
    if (picked == null) return;
    setState(() => _processing = true);
    try {
      final quality =
          await ref.read(secureTokenStorageProvider).readCompressionQuality() ??
              78;
      final compressed = await ImageCompressionService.compressFile(
        picked.path,
        quality: quality,
      );
      if (mounted) {
        Navigator.of(context).pop(
          OfflineQueuedDevicePhoto(
            slot: _slot,
            fileName: compressed.fileName,
            mimeType: compressed.mimeType,
            localBase64: compressed.base64Data,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _processing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Capture Device Photo')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DropdownButtonFormField<String>(
              value: _slot,
              decoration: const InputDecoration(labelText: 'Photograph Slot'),
              items: const [
                DropdownMenuItem(
                  value: 'FRONT_SCREEN',
                  child: Text('Front Screen'),
                ),
                DropdownMenuItem(
                  value: 'BACK_PANEL',
                  child: Text('Back Panel'),
                ),
                DropdownMenuItem(
                  value: 'IMEI_SCREEN_PHOTO',
                  child: Text('IMEI Screen (*#06#)'),
                ),
                DropdownMenuItem(
                  value: 'BOX_STICKER',
                  child: Text('Box / Sticker'),
                ),
              ],
              onChanged: (v) => setState(() => _slot = v ?? 'FRONT_SCREEN'),
            ),
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: _processing ? null : _capture,
              icon: const Icon(Icons.camera_alt),
              label: Text(
                _processing ? 'Compressing Image...' : 'Open Camera & Capture',
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class ImagePreviewScreen extends StatelessWidget {
  final OfflineQueuedDevicePhoto photo;

  const ImagePreviewScreen({super.key, required this.photo});

  @override
  Widget build(BuildContext context) {
    final Uint8List? bytes = photo.localBase64 != null
        ? base64Decode(photo.localBase64!.split(',').last)
        : null;
    return Scaffold(
      appBar: AppBar(title: Text('Preview · ${photo.slot}')),
      body: Center(
        child: bytes != null
            ? Image.memory(bytes, fit: BoxFit.contain)
            : Text('Uploaded File ID: ${photo.uploadedFileId ?? 'N/A'}'),
      ),
    );
  }
}

class TermsAndConditionsScreen extends ConsumerWidget {
  final TermsVersionModel? terms;

  const TermsAndConditionsScreen({super.key, required this.terms});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final wizard = ref.watch(purchaseWizardProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${terms?.title ?? 'Purchase Agreement'} (${terms?.versionCode ?? 'v1.0'})',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Text(
                  terms?.content ??
                      'Seller declares lawful ownership and free title of all devices sold to MAS Q TRADING.',
                  style: const TextStyle(fontSize: 12, height: 1.45),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        CheckboxListTile(
          value: wizard.sellerReviewedCompleteText,
          onChanged: (v) => ref
              .read(purchaseWizardProvider.notifier)
              .updateAgreement(sellerReviewedCompleteText: v ?? false),
          title: const Text(
            'Seller personally reviewed the full agreement text above and explicitly accepted it.',
            style: TextStyle(fontSize: 13),
          ),
        ),
        TextFormField(
          initialValue: wizard.acceptedByName,
          decoration: const InputDecoration(
            labelText: 'Seller Signatory Full Name *',
          ),
          onChanged: (v) => ref
              .read(purchaseWizardProvider.notifier)
              .updateAgreement(acceptedByName: v),
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: () async {
            final sig = await Navigator.of(context).push<String>(
              MaterialPageRoute(builder: (_) => const SignatureScreen()),
            );
            if (sig != null) {
              ref
                  .read(purchaseWizardProvider.notifier)
                  .updateAgreement(sellerSignatureBase64: sig);
            }
          },
          icon: const Icon(Icons.draw_outlined),
          label: Text(
            wizard.sellerSignatureBase64 == null
                ? 'Capture Seller Signature'
                : 'Signature Captured (Tap to Redraw)',
          ),
        ),
      ],
    );
  }
}

class SignatureScreen extends StatefulWidget {
  const SignatureScreen({super.key});

  @override
  State<SignatureScreen> createState() => _SignatureScreenState();
}

class _SignatureScreenState extends State<SignatureScreen> {
  final _controller = SignatureController(
    penStrokeWidth: 3,
    penColor: MasqTheme.slate900,
    exportBackgroundColor: Colors.white,
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_controller.isEmpty) return;
    final bytes = await _controller.toPngBytes();
    if (bytes == null || !mounted) return;
    Navigator.of(context).pop('data:image/png;base64,${base64Encode(bytes)}');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Seller Signature')),
      body: Column(
        children: [
          Expanded(
            child: Container(
              margin: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                border: Border.all(color: MasqTheme.slate200, width: 1.5),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Signature(
                controller: _controller,
                backgroundColor: Colors.white,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _controller.clear,
                    child: const Text('Clear'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  flex: 2,
                  child: FilledButton(
                    onPressed: _save,
                    child: const Text('Save Signature'),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class PurchaseReviewScreen extends ConsumerWidget {
  final PurchaseWizardState wizard;

  const PurchaseReviewScreen({super.key, required this.wizard});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Seller: ${wizard.selectedSeller?.fullName ?? '-'}',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                Text('Devices: ${wizard.devices.length}'),
                Text('Payment: ${wizard.paymentMethod}'),
                Text(
                  'Total Payable: INR ${wizard.totalAmount.toStringAsFixed(2)}',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        CheckboxListTile(
          value: wizard.declarationConfirmed,
          onChanged: (v) => ref
              .read(purchaseWizardProvider.notifier)
              .updateAgreement(declarationConfirmed: v ?? false),
          title: const Text(
            'Employee Declaration: IMEIs, photographs, condition grade, and lock clearance are verified.',
            style: TextStyle(fontSize: 13),
          ),
        ),
      ],
    );
  }
}

class PurchaseConfirmationScreen extends StatelessWidget {
  final PurchaseWizardState wizard;
  final bool submitting;
  final VoidCallback onSubmitServer;
  final VoidCallback onSaveDraft;
  final VoidCallback onQueueOffline;

  const PurchaseConfirmationScreen({
    super.key,
    required this.wizard,
    required this.submitting,
    required this.onSubmitServer,
    required this.onSaveDraft,
    required this.onQueueOffline,
  });

  @override
  Widget build(BuildContext context) {
    if (wizard.queuedOffline) {
      return Card(
        color: MasqTheme.amber100,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'OFFLINE QUEUED · NOT COMPLETED',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
              ),
              const SizedBox(height: 6),
              const Text(
                'This transaction is saved securely on this phone and will sync when connectivity returns. It is NOT a completed purchase yet.',
              ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: () => context.go('/purchases'),
                child: const Text('View Offline Sync Queue'),
              ),
            ],
          ),
        ),
      );
    }

    if (wizard.submittedPurchase != null) {
      final p = wizard.submittedPurchase!;
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                '${p.transactionNumber} · ${p.status}',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 6),
              Text('Net Payable: INR ${p.totalAmount}'),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: () => context.go('/purchases/${p.id}/receipt'),
                child: const Text('Open Receipt Preview'),
              ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: () => context.go('/purchases/${p.id}'),
                child: const Text('Open Purchase Detail'),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FilledButton(
          onPressed: submitting ? null : onSubmitServer,
          child: Text(
            submitting ? 'Submitting Transaction...' : 'Confirm & Submit Now',
          ),
        ),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: submitting ? null : onSaveDraft,
          child: const Text('Save Server Draft'),
        ),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: submitting ? null : onQueueOffline,
          child: const Text('Queue Offline Draft (If No Signal)'),
        ),
      ],
    );
  }
}

class ReceiptPreviewScreen extends ConsumerStatefulWidget {
  final String purchaseId;
  final ReceiptSummaryModel? initialReceipt;

  const ReceiptPreviewScreen({
    super.key,
    required this.purchaseId,
    this.initialReceipt,
  });

  @override
  ConsumerState<ReceiptPreviewScreen> createState() =>
      _ReceiptPreviewScreenState();
}

class _ReceiptPreviewScreenState extends ConsumerState<ReceiptPreviewScreen> {
  ReceiptSummaryModel? _receipt;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _receipt = widget.initialReceipt;
    if (_receipt != null) {
      _loading = false;
    } else {
      _issueOrLoad();
    }
  }

  Future<void> _issueOrLoad() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rec = await ref
          .read(purchasesRepositoryProvider)
          .issueOrFetchReceipt(widget.purchaseId);
      if (mounted) {
        setState(() {
          _receipt = rec;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _loading = false;
        });
      }
    }
  }

  Future<void> _printPdf() async {
    if (_receipt == null) return;
    final bytes = await ref
        .read(purchasesRepositoryProvider)
        .downloadProtectedPdf(_receipt!.contentUrl);
    await Printing.layoutPdf(
      onLayout: (_) async => Uint8List.fromList(bytes),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Purchase Receipt')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Text(_error!),
                  ),
                )
              : Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _receipt?.receiptNumber ?? 'Official Receipt',
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'Verification Code: ${_receipt?.verificationCode ?? '-'}',
                              ),
                              Text('Status: ${_receipt?.status ?? 'ISSUED'}'),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        onPressed: _printPdf,
                        icon: const Icon(Icons.picture_as_pdf_outlined),
                        label: const Text('Preview / Print Official PDF'),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton(
                        onPressed: () => context.go('/home'),
                        child: const Text('Return to Home Dashboard'),
                      ),
                    ],
                  ),
                ),
    );
  }
}
