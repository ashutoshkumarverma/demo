import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../data/models/app_models.dart';
import '../home/home_dashboard_screen.dart';

class PurchaseHistoryScreen extends ConsumerStatefulWidget {
  const PurchaseHistoryScreen({super.key});

  @override
  ConsumerState<PurchaseHistoryScreen> createState() =>
      _PurchaseHistoryScreenState();
}

class _PurchaseHistoryScreenState
    extends ConsumerState<PurchaseHistoryScreen> {
  final _searchCtrl = TextEditingController();
  String _statusFilter = '';
  List<PurchaseSummaryRow> _rows = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref
          .read(purchasesRepositoryProvider)
          .listPurchases(search: _searchCtrl.text, status: _statusFilter);
      if (mounted) {
        setState(() {
          _rows = list;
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

  @override
  Widget build(BuildContext context) {
    final offlineState = ref.watch(offlineDraftQueueProvider);

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Purchases & Sync Queue'),
          bottom: TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: const Color(0xFFCBD5E1),
            indicatorColor: MasqTheme.amber600,
            tabs: [
              Tab(text: 'Server (${_rows.length})'),
              Tab(text: 'Offline Queue (${offlineState.drafts.length})'),
            ],
          ),
        ),
        bottomNavigationBar: const MasqBottomNav(currentIndex: 1),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () {
            ref.read(purchaseWizardProvider.notifier).reset();
            context.push('/purchase/new');
          },
          icon: const Icon(Icons.add),
          label: const Text('New Purchase'),
        ),
        body: TabBarView(
          children: [
            Column(
              children: [
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _searchCtrl,
                          onSubmitted: (_) => _load(),
                          decoration: const InputDecoration(
                            hintText: 'Search txn #, seller...',
                            prefixIcon: Icon(Icons.search),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      DropdownButton<String>(
                        value: _statusFilter,
                        items: const [
                          DropdownMenuItem(value: '', child: Text('All')),
                          DropdownMenuItem(
                            value: 'COMPLETED',
                            child: Text('Completed'),
                          ),
                          DropdownMenuItem(
                            value: 'PENDING_APPROVAL',
                            child: Text('Pending'),
                          ),
                          DropdownMenuItem(
                            value: 'DRAFT',
                            child: Text('Draft'),
                          ),
                        ],
                        onChanged: (v) {
                          setState(() => _statusFilter = v ?? '');
                          _load();
                        },
                      ),
                    ],
                  ),
                ),
                if (_error != null)
                  Text(
                    _error!,
                    style: const TextStyle(color: MasqTheme.red600),
                  ),
                Expanded(
                  child: _loading
                      ? const Center(child: CircularProgressIndicator())
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.builder(
                            padding: const EdgeInsets.fromLTRB(12, 0, 12, 80),
                            itemCount: _rows.length,
                            itemBuilder: (_, i) {
                              final p = _rows[i];
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Card(
                                  child: ListTile(
                                    onTap: () =>
                                        context.push('/purchases/${p.id}'),
                                    title: Text(
                                      p.transactionNumber,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    subtitle: Text(
                                      '${p.sellerName} · ${p.deviceCount} devices',
                                    ),
                                    trailing: Column(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      crossAxisAlignment:
                                          CrossAxisAlignment.end,
                                      children: [
                                        Text('INR ${p.totalAmount}'),
                                        Text(
                                          p.status,
                                          style: const TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                ),
              ],
            ),
            ListView(
              padding: const EdgeInsets.all(14),
              children: [
                if (offlineState.drafts.isEmpty)
                  const Card(
                    child: Padding(
                      padding: EdgeInsets.all(16),
                      child: Text('No offline drafts pending sync.'),
                    ),
                  )
                else ...[
                  FilledButton.icon(
                    onPressed: offlineState.syncing
                        ? null
                        : () async {
                            await ref
                                .read(offlineDraftQueueProvider.notifier)
                                .syncPendingDrafts();
                            await _load();
                          },
                    icon: const Icon(Icons.sync),
                    label: Text(
                      offlineState.syncing
                          ? 'Synchronising...'
                          : 'Sync Queued Drafts Now',
                    ),
                  ),
                  const SizedBox(height: 12),
                  ...offlineState.drafts.map(
                    (d) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Card(
                        color: MasqTheme.amber100,
                        child: ListTile(
                          title: Text(
                            '${d.sellerName} · INR ${d.totalAmount.toStringAsFixed(2)}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          subtitle: Text(d.displayStatusLabel),
                          trailing: IconButton(
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () => ref
                                .read(offlineDraftQueueProvider.notifier)
                                .removeDraft(d.localQueueId),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class PurchaseDetailScreen extends ConsumerStatefulWidget {
  final String purchaseId;

  const PurchaseDetailScreen({super.key, required this.purchaseId});

  @override
  ConsumerState<PurchaseDetailScreen> createState() =>
      _PurchaseDetailScreenState();
}

class _PurchaseDetailScreenState extends ConsumerState<PurchaseDetailScreen> {
  PurchaseDetailModel? _detail;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final d = await ref
          .read(purchasesRepositoryProvider)
          .getPurchaseById(widget.purchaseId);
      if (mounted) {
        setState(() {
          _detail = d;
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

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authControllerProvider).user;
    final canChallan = user?.hasPermission('challans:manage') ?? false;

    return Scaffold(
      appBar: AppBar(title: const Text('Purchase Detail')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${_detail!.transactionNumber} · ${_detail!.status}',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text('Seller: ${_detail!.sellerName}'),
                            Text(
                              'Payment: ${_detail!.paymentMethod} · INR ${_detail!.totalAmount}',
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: () => context
                                .push('/purchases/${_detail!.id}/receipt'),
                            icon: const Icon(Icons.receipt_long_outlined),
                            label: const Text('Receipt'),
                          ),
                        ),
                        if (canChallan) ...[
                          const SizedBox(width: 10),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => context
                                  .push('/purchases/${_detail!.id}/challan'),
                              icon: const Icon(Icons.local_shipping_outlined),
                              label: const Text('Generate Challan'),
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Devices',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 8),
                    ..._detail!.items.map(
                      (item) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Card(
                          child: ListTile(
                            title: Text(
                              '${item.brandName} ${item.modelName} (${item.storageSpec})',
                            ),
                            subtitle: Text(
                              'IMEI: ${item.imeis.join(', ')} · ${item.conditionGrade}',
                            ),
                            trailing: Text('INR ${item.agreedUnitPrice}'),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
    );
  }
}

class ChallanGenerationScreen extends ConsumerStatefulWidget {
  final String purchaseId;

  const ChallanGenerationScreen({super.key, required this.purchaseId});

  @override
  ConsumerState<ChallanGenerationScreen> createState() =>
      _ChallanGenerationScreenState();
}

class _ChallanGenerationScreenState
    extends ConsumerState<ChallanGenerationScreen> {
  final _dispatchPartyCtrl = TextEditingController();
  final _fromLocationCtrl = TextEditingController();
  final _receivingPartyCtrl = TextEditingController(text: 'MAS Q TRADING');
  final _toLocationCtrl = TextEditingController(
    text: 'Sector 63, Noida, Uttar Pradesh — 201301',
  );
  final _courierCtrl = TextEditingController();
  final _trackingCtrl = TextEditingController();
  final _handlerCtrl = TextEditingController();
  bool _destinationConfirmed = false;
  bool _submitting = false;
  PurchaseDetailModel? _purchase;
  DeliveryChallanModel? _created;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadPurchase();
  }

  @override
  void dispose() {
    _dispatchPartyCtrl.dispose();
    _fromLocationCtrl.dispose();
    _receivingPartyCtrl.dispose();
    _toLocationCtrl.dispose();
    _courierCtrl.dispose();
    _trackingCtrl.dispose();
    _handlerCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadPurchase() async {
    final p = await ref
        .read(purchasesRepositoryProvider)
        .getPurchaseById(widget.purchaseId);
    final user = ref.read(authControllerProvider).user;
    if (mounted) {
      setState(() {
        _purchase = p;
        _dispatchPartyCtrl.text = p.sellerName;
        _handlerCtrl.text = user?.fullName ?? 'Logistics Desk';
      });
    }
  }

  Future<void> _submit() async {
    if (_purchase == null || !_destinationConfirmed) {
      setState(() => _error = 'Confirm destination address before generating.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final challan =
          await ref.read(purchasesRepositoryProvider).createChallan({
        'purchaseId': _purchase!.id,
        'purpose': 'INTER_STATE_INWARD_COURIER',
        'documentType': 'INTER_STATE_INWARD_COURIER',
        'challanDate': DateTime.now().toUtc().toIso8601String(),
        'purchaseReference': _purchase!.transactionNumber,
        'dispatchingPartyName': _dispatchPartyCtrl.text.trim(),
        'fromLocation': _fromLocationCtrl.text.trim(),
        'receivingPartyName': _receivingPartyCtrl.text.trim(),
        'toLocation': _toLocationCtrl.text.trim(),
        'destinationConfirmed': true,
        'transportMode': 'COURIER',
        if (_courierCtrl.text.trim().isNotEmpty)
          'courierName': _courierCtrl.text.trim(),
        if (_trackingCtrl.text.trim().isNotEmpty)
          'trackingReference': _trackingCtrl.text.trim(),
        'handlerName': _handlerCtrl.text.trim(),
        'dispatchImmediately': true,
        'items': _purchase!.items
            .map((it) => {'deviceId': it.deviceId, 'quantity': 1})
            .toList(),
      });
      if (mounted) setState(() => _created = challan);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authControllerProvider).user;
    if (!(user?.hasPermission('challans:manage') ?? false)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Delivery Challan')),
        body: const Center(
          child: Text('Permission required: challans:manage'),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Generate Delivery Challan')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_error != null) ...[
            Text(_error!, style: const TextStyle(color: MasqTheme.red600)),
            const SizedBox(height: 10),
          ],
          if (_created != null)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Challan ${_created!.challanNumber}',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    Text('Verification Code: ${_created!.verificationCode}'),
                    Text('Status: ${_created!.status}'),
                  ],
                ),
              ),
            )
          else ...[
            TextField(
              controller: _dispatchPartyCtrl,
              decoration:
                  const InputDecoration(labelText: 'Dispatching Party'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _fromLocationCtrl,
              decoration:
                  const InputDecoration(labelText: 'Dispatch Origin Address *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _receivingPartyCtrl,
              decoration:
                  const InputDecoration(labelText: 'Receiving Party'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _toLocationCtrl,
              decoration: const InputDecoration(labelText: 'Destination *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _courierCtrl,
              decoration:
                  const InputDecoration(labelText: 'Courier / Carrier Name'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _trackingCtrl,
              decoration:
                  const InputDecoration(labelText: 'AWB / Tracking Reference'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _handlerCtrl,
              decoration:
                  const InputDecoration(labelText: 'Handler Full Name *'),
            ),
            CheckboxListTile(
              value: _destinationConfirmed,
              onChanged: (v) =>
                  setState(() => _destinationConfirmed = v ?? false),
              title: const Text(
                'Confirm destination address and device list on company letterhead.',
                style: TextStyle(fontSize: 13),
              ),
            ),
            const SizedBox(height: 10),
            FilledButton(
              onPressed: _submitting ? null : _submit,
              child: Text(
                _submitting ? 'Generating...' : 'Generate Delivery Challan',
              ),
            ),
          ],
        ],
      ),
    );
  }
}
