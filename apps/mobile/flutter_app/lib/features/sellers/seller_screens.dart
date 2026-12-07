import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../data/models/app_models.dart';
import '../home/home_dashboard_screen.dart';

class SellerListScreen extends ConsumerStatefulWidget {
  const SellerListScreen({super.key});

  @override
  ConsumerState<SellerListScreen> createState() => _SellerListScreenState();
}

class _SellerListScreenState extends ConsumerState<SellerListScreen> {
  final _searchCtrl = TextEditingController();
  List<SellerSummaryRow> _sellers = [];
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
      final rows = await ref
          .read(sellersRepositoryProvider)
          .listSellers(search: _searchCtrl.text);
      if (mounted) {
        setState(() {
          _sellers = rows;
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
    return Scaffold(
      appBar: AppBar(
        title: const Text('Sellers'),
        actions: [
          IconButton(
            onPressed: () => context.push('/sellers/new'),
            icon: const Icon(Icons.person_add_alt_1),
            tooltip: 'Register Seller',
          ),
        ],
      ),
      bottomNavigationBar: const MasqBottomNav(currentIndex: 2),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push('/sellers/new'),
        icon: const Icon(Icons.add),
        label: const Text('New Seller'),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchCtrl,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _load(),
                    decoration: const InputDecoration(
                      hintText: 'Search name, phone, seller code...',
                      prefixIcon: Icon(Icons.search),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filled(
                  onPressed: _load,
                  icon: const Icon(Icons.arrow_forward),
                ),
              ],
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: Text(
                _error!,
                style: const TextStyle(color: MasqTheme.red600, fontSize: 13),
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _load,
                    child: _sellers.isEmpty
                        ? const Center(child: Text('No matching sellers found.'))
                        : ListView.builder(
                            padding: const EdgeInsets.fromLTRB(14, 0, 14, 80),
                            itemCount: _sellers.length,
                            itemBuilder: (_, i) {
                              final s = _sellers[i];
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Card(
                                  child: ListTile(
                                    onTap: () =>
                                        context.push('/sellers/${s.id}'),
                                    title: Text(
                                      s.fullName,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    subtitle: Text(
                                      '${s.sellerCode} · ${s.primaryPhone}',
                                      style: const TextStyle(fontSize: 12),
                                    ),
                                    trailing: Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 4,
                                      ),
                                      decoration: BoxDecoration(
                                        color: s.latestVerificationStatus ==
                                                'VERIFIED'
                                            ? const Color(0xFFECFDF5)
                                            : MasqTheme.amber100,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Text(
                                        s.latestVerificationStatus,
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          color: s.latestVerificationStatus ==
                                                  'VERIFIED'
                                              ? MasqTheme.emerald600
                                              : MasqTheme.amber600,
                                        ),
                                      ),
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
    );
  }
}

class NewSellerRegistrationScreen extends ConsumerStatefulWidget {
  const NewSellerRegistrationScreen({super.key});

  @override
  ConsumerState<NewSellerRegistrationScreen> createState() =>
      _NewSellerRegistrationScreenState();
}

class _NewSellerRegistrationScreenState
    extends ConsumerState<NewSellerRegistrationScreen> {
  final _formKey = GlobalKey<FormState>();
  String _sellerType = 'INDIVIDUAL';
  final _fullNameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _businessCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _line1Ctrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _stateCtrl = TextEditingController();
  final _pinCtrl = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _fullNameCtrl.dispose();
    _phoneCtrl.dispose();
    _businessCtrl.dispose();
    _emailCtrl.dispose();
    _line1Ctrl.dispose();
    _cityCtrl.dispose();
    _stateCtrl.dispose();
    _pinCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final created = await ref.read(sellersRepositoryProvider).registerSeller({
        'sellerType': _sellerType,
        'fullName': _fullNameCtrl.text.trim(),
        if (_businessCtrl.text.trim().isNotEmpty)
          'businessName': _businessCtrl.text.trim(),
        'primaryPhone': _phoneCtrl.text.trim(),
        if (_emailCtrl.text.trim().isNotEmpty) 'email': _emailCtrl.text.trim(),
        'address': {
          'line1': _line1Ctrl.text.trim(),
          'city': _cityCtrl.text.trim(),
          'state': _stateCtrl.text.trim(),
          'postalCode': _pinCtrl.text.trim(),
        },
      });
      if (mounted) {
        context.pushReplacement('/sellers/${created.id}/kyc');
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Register Seller')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_error != null) ...[
                  Text(
                    _error!,
                    style: const TextStyle(color: MasqTheme.red600),
                  ),
                  const SizedBox(height: 10),
                ],
                DropdownButtonFormField<String>(
                  value: _sellerType,
                  decoration: const InputDecoration(labelText: 'Seller Category'),
                  items: const [
                    DropdownMenuItem(
                      value: 'INDIVIDUAL',
                      child: Text('Individual Seller'),
                    ),
                    DropdownMenuItem(
                      value: 'DEALER',
                      child: Text('Mobile Dealer'),
                    ),
                    DropdownMenuItem(
                      value: 'BUSINESS',
                      child: Text('Business / Company'),
                    ),
                  ],
                  onChanged: (v) =>
                      setState(() => _sellerType = v ?? 'INDIVIDUAL'),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _fullNameCtrl,
                  textInputAction: TextInputAction.next,
                  decoration: const InputDecoration(labelText: 'Full Name *'),
                  validator: (v) =>
                      (v == null || v.trim().length < 2) ? 'Required' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _phoneCtrl,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.next,
                  decoration: const InputDecoration(
                    labelText: 'Mobile Number * (+91...)',
                  ),
                  validator: (v) => (v == null || v.trim().length < 10)
                      ? 'Enter a valid mobile number'
                      : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _businessCtrl,
                  textInputAction: TextInputAction.next,
                  decoration: const InputDecoration(
                    labelText: 'Business / Shop Name (optional)',
                  ),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  decoration:
                      const InputDecoration(labelText: 'Email (optional)'),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _line1Ctrl,
                  textInputAction: TextInputAction.next,
                  decoration:
                      const InputDecoration(labelText: 'Street Address *'),
                  validator: (v) =>
                      (v == null || v.trim().length < 3) ? 'Required' : null,
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        controller: _cityCtrl,
                        textInputAction: TextInputAction.next,
                        decoration: const InputDecoration(labelText: 'City *'),
                        validator: (v) => (v == null || v.trim().isEmpty)
                            ? 'Required'
                            : null,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextFormField(
                        controller: _stateCtrl,
                        textInputAction: TextInputAction.next,
                        decoration: const InputDecoration(labelText: 'State *'),
                        validator: (v) => (v == null || v.trim().isEmpty)
                            ? 'Required'
                            : null,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _pinCtrl,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  decoration:
                      const InputDecoration(labelText: '6-digit PIN Code *'),
                  validator: (v) =>
                      (v == null || !RegExp(r'^[0-9]{6}$').hasMatch(v.trim()))
                          ? 'Enter 6-digit PIN'
                          : null,
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _saving ? null : _submit,
                  child: Text(
                    _saving
                        ? 'Registering...'
                        : 'Save Seller & Continue to KYC',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class SellerProfileScreen extends ConsumerStatefulWidget {
  final String sellerId;

  const SellerProfileScreen({super.key, required this.sellerId});

  @override
  ConsumerState<SellerProfileScreen> createState() =>
      _SellerProfileScreenState();
}

class _SellerProfileScreenState extends ConsumerState<SellerProfileScreen> {
  SellerDetail? _detail;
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
          .read(sellersRepositoryProvider)
          .getSellerById(widget.sellerId);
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
    return Scaffold(
      appBar: AppBar(title: const Text('Seller Profile')),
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
                              '${_detail!.sellerCode} · ${_detail!.sellerType}',
                              style: const TextStyle(
                                fontSize: 12,
                                color: MasqTheme.slate500,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _detail!.fullName,
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            if (_detail!.businessName != null)
                              Text(_detail!.businessName!),
                            const SizedBox(height: 8),
                            Text('Mobile: ${_detail!.primaryPhone}'),
                            if (_detail!.city != null)
                              Text(
                                '${_detail!.addressLine1 ?? ''}, ${_detail!.city}, ${_detail!.state ?? ''} ${_detail!.postalCode ?? ''}',
                              ),
                            const SizedBox(height: 10),
                            Text(
                              'KYC Status: ${_detail!.latestVerificationStatus}',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: _detail!.latestVerificationStatus ==
                                        'VERIFIED'
                                    ? MasqTheme.emerald600
                                    : MasqTheme.amber600,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              await context.push('/sellers/${_detail!.id}/kyc');
                              await _load();
                            },
                            icon: const Icon(Icons.verified_user_outlined),
                            label: const Text('KYC Verification'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: () {
                              ref.read(purchaseWizardProvider.notifier).reset();
                              ref
                                  .read(purchaseWizardProvider.notifier)
                                  .selectSeller(
                                    SellerSummaryRow(
                                      id: _detail!.id,
                                      sellerCode: _detail!.sellerCode,
                                      sellerType: _detail!.sellerType,
                                      fullName: _detail!.fullName,
                                      businessName: _detail!.businessName,
                                      primaryPhone: _detail!.primaryPhone,
                                      email: _detail!.email,
                                      status: _detail!.status,
                                      city: _detail!.city,
                                      state: _detail!.state,
                                      postalCode: _detail!.postalCode,
                                      latestVerificationStatus:
                                          _detail!.latestVerificationStatus,
                                      purchaseCount: 0,
                                    ),
                                  );
                              context.push('/purchase/new');
                            },
                            icon: const Icon(Icons.shopping_bag_outlined),
                            label: const Text('Start Purchase'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'Verification History',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 8),
                    if (_detail!.verifications.isEmpty)
                      const Card(
                        child: Padding(
                          padding: EdgeInsets.all(14),
                          child: Text('No KYC records captured yet.'),
                        ),
                      )
                    else
                      ..._detail!.verifications.map(
                        (v) => Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Card(
                            child: ListTile(
                              title: Text(v.verificationRef),
                              subtitle: Text(
                                '${v.verificationProvider} · ID: ${v.maskedIdentifier}',
                              ),
                              trailing: Text(
                                v.status,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
    );
  }
}

class KycVerificationScreen extends ConsumerStatefulWidget {
  final String sellerId;

  const KycVerificationScreen({super.key, required this.sellerId});

  @override
  ConsumerState<KycVerificationScreen> createState() =>
      _KycVerificationScreenState();
}

class _KycVerificationScreenState
    extends ConsumerState<KycVerificationScreen> {
  bool _consentChecked = false;
  String? _consentId;
  String _provider = 'SANDBOX_TEST_ADAPTER';
  String _documentType = 'AADHAAR_MASKED_LAST4';
  final _lastFourCtrl = TextEditingController();
  SellerDetail? _detail;
  bool _busy = false;
  String? _error;
  String? _notice;

  @override
  void initState() {
    super.initState();
    _loadSeller();
  }

  @override
  void dispose() {
    _lastFourCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSeller() async {
    final detail =
        await ref.read(sellersRepositoryProvider).getSellerById(widget.sellerId);
    if (mounted) setState(() => _detail = detail);
  }

  Future<void> _recordConsent() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final id = await ref.read(sellersRepositoryProvider).recordConsent(
            widget.sellerId,
            'Seller voluntarily consents to MAS Q TRADING identity verification with masked ID only (no full Aadhaar stored).',
          );
      setState(() {
        _consentId = id;
        _notice = 'Seller consent captured.';
      });
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _initiateKyc() async {
    final raw = _lastFourCtrl.text.trim();
    if (RegExp(r'^\d{12}$').hasMatch(raw)) {
      setState(
        () => _error =
            'Security Policy: Never enter a 12-digit Aadhaar number. Enter last 4 digits only.',
      );
      return;
    }
    if (!RegExp(r'^[A-Za-z0-9]{4}$').hasMatch(raw)) {
      setState(
        () => _error = 'Enter exactly the last 4 digits or characters.',
      );
      return;
    }
    if (_consentId == null) return;

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final verif = await ref.read(sellersRepositoryProvider).initiateKyc(
            sellerId: widget.sellerId,
            consentId: _consentId!,
            provider: _provider,
            documentType: _documentType,
            maskedLastFour: raw.toUpperCase(),
          );
      _lastFourCtrl.clear();
      setState(() => _notice = 'KYC initiated: ${verif.verificationRef}');
      await _loadSeller();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _completeSandbox(String verifId, String outcome) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sellersRepositoryProvider).completeSandboxVerification(
            sellerId: widget.sellerId,
            verificationId: verifId,
            outcome: outcome,
          );
      await _loadSeller();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Seller KYC Verification')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            color: MasqTheme.amber100,
            child: const Padding(
              padding: EdgeInsets.all(12),
              child: Text(
                'SANDBOX / OFFICIAL ALT-ID KYC: Plaintext 12-digit Aadhaar numbers are strictly blocked.',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              ),
            ),
          ),
          const SizedBox(height: 12),
          if (_error != null) ...[
            Text(_error!, style: const TextStyle(color: MasqTheme.red600)),
            const SizedBox(height: 10),
          ],
          if (_notice != null) ...[
            Text(_notice!, style: const TextStyle(color: MasqTheme.emerald600)),
            const SizedBox(height: 10),
          ],
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _consentChecked,
                    onChanged: (v) =>
                        setState(() => _consentChecked = v ?? false),
                    title: const Text(
                      'Seller explicitly agrees to identity verification consent.',
                      style: TextStyle(fontSize: 13),
                    ),
                  ),
                  OutlinedButton(
                    onPressed:
                        (!_consentChecked || _busy) ? null : _recordConsent,
                    child: Text(
                      _consentId == null
                          ? '1. Record Seller Consent'
                          : 'Consent Recorded',
                    ),
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    value: _provider,
                    decoration: const InputDecoration(labelText: 'KYC Adapter'),
                    items: const [
                      DropdownMenuItem(
                        value: 'SANDBOX_TEST_ADAPTER',
                        child: Text('Sandbox / Test Adapter (Simulation)'),
                      ),
                      DropdownMenuItem(
                        value: 'OFFICIALLY_ACCEPTED_ALT_ID',
                        child: Text('Officially Accepted Alt ID'),
                      ),
                    ],
                    onChanged: (v) =>
                        setState(() => _provider = v ?? 'SANDBOX_TEST_ADAPTER'),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    value: _documentType,
                    decoration:
                        const InputDecoration(labelText: 'Document Type'),
                    items: const [
                      DropdownMenuItem(
                        value: 'AADHAAR_MASKED_LAST4',
                        child: Text('Aadhaar (Last 4 Digits Only)'),
                      ),
                      DropdownMenuItem(
                        value: 'PAN_CARD',
                        child: Text('PAN Card (Last 4)'),
                      ),
                      DropdownMenuItem(
                        value: 'DRIVING_LICENCE',
                        child: Text('Driving Licence (Last 4)'),
                      ),
                      DropdownMenuItem(
                        value: 'PASSPORT',
                        child: Text('Passport (Last 4)'),
                      ),
                    ],
                    onChanged: (v) => setState(
                      () => _documentType = v ?? 'AADHAAR_MASKED_LAST4',
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _lastFourCtrl,
                    maxLength: 4,
                    textCapitalization: TextCapitalization.characters,
                    decoration: const InputDecoration(
                      labelText: 'Masked Last 4 Digits / Characters *',
                    ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed:
                        (_consentId == null || _busy) ? null : _initiateKyc,
                    child: const Text('2. Initiate Verification'),
                  ),
                ],
              ),
            ),
          ),
          if (_detail != null && _detail!.verifications.isNotEmpty) ...[
            const SizedBox(height: 16),
            const Text(
              'Recent Attempts',
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            ..._detail!.verifications.map(
              (v) => Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${v.verificationRef} · ${v.status}',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      Text(
                        '${v.verificationProvider} · ID ${v.maskedIdentifier}',
                        style: const TextStyle(fontSize: 12),
                      ),
                      if (v.isSandboxVerification && v.status == 'PENDING')
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Row(
                            children: [
                              Expanded(
                                child: OutlinedButton(
                                  onPressed: _busy
                                      ? null
                                      : () =>
                                          _completeSandbox(v.id, 'VERIFIED'),
                                  child: const Text('Simulate Pass'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: OutlinedButton(
                                  onPressed: _busy
                                      ? null
                                      : () => _completeSandbox(v.id, 'FAILED'),
                                  child: const Text('Simulate Fail'),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
