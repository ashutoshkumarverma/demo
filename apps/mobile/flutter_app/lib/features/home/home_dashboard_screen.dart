import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../data/models/app_models.dart';

class MasqBottomNav extends StatelessWidget {
  final int currentIndex;

  const MasqBottomNav({super.key, required this.currentIndex});

  @override
  Widget build(BuildContext context) {
    return NavigationBar(
      selectedIndex: currentIndex,
      onDestinationSelected: (idx) {
        switch (idx) {
          case 0:
            context.go('/home');
            break;
          case 1:
            context.go('/purchases');
            break;
          case 2:
            context.go('/sellers');
            break;
          case 3:
            context.go('/notifications');
            break;
          case 4:
            context.go('/profile');
            break;
        }
      },
      destinations: const [
        NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
        NavigationDestination(
          icon: Icon(Icons.receipt_long_outlined),
          label: 'Purchases',
        ),
        NavigationDestination(
          icon: Icon(Icons.people_outline),
          label: 'Sellers',
        ),
        NavigationDestination(
          icon: Icon(Icons.notifications_outlined),
          label: 'Alerts',
        ),
        NavigationDestination(
          icon: Icon(Icons.person_outline),
          label: 'Profile',
        ),
      ],
    );
  }
}

class HomeDashboardScreen extends ConsumerStatefulWidget {
  const HomeDashboardScreen({super.key});

  @override
  ConsumerState<HomeDashboardScreen> createState() =>
      _HomeDashboardScreenState();
}

class _HomeDashboardScreenState extends ConsumerState<HomeDashboardScreen> {
  EmployeeDashboardSummary? _summary;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data =
          await ref.read(purchasesRepositoryProvider).fetchDashboardSummary();
      if (mounted) {
        setState(() {
          _summary = data;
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
    final offlineState = ref.watch(offlineDraftQueueProvider);
    final summary = _summary;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'MAS Q TRADING · ${user?.employeeCode ?? ''}',
              style: const TextStyle(
                fontSize: 11,
                color: MasqTheme.amber600,
                fontWeight: FontWeight.w700,
              ),
            ),
            Text(
              user?.fullName ?? 'Employee Workspace',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: () => context.push('/settings'),
            icon: const Icon(Icons.settings_outlined),
            tooltip: 'Settings',
          ),
        ],
      ),
      bottomNavigationBar: const MasqBottomNav(currentIndex: 0),
      body: RefreshIndicator(
        onRefresh: _loadDashboard,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            FilledButton.icon(
              onPressed: () {
                ref.read(purchaseWizardProvider.notifier).reset();
                context.push('/purchase/new');
              },
              icon: const Icon(Icons.add_circle_outline),
              label: const Text('New Mobile Purchase (10-Step)'),
            ),
            const SizedBox(height: 12),
            if (offlineState.drafts.isNotEmpty) ...[
              Card(
                color: MasqTheme.amber100,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${offlineState.drafts.length} Offline Draft(s) Queued — Not Completed',
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          color: MasqTheme.slate900,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Queued items have not been confirmed on the central server yet.',
                        style: TextStyle(fontSize: 12),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: offlineState.syncing
                                  ? null
                                  : () async {
                                      await ref
                                          .read(offlineDraftQueueProvider
                                              .notifier)
                                          .syncPendingDrafts();
                                      await _loadDashboard();
                                    },
                              child: Text(
                                offlineState.syncing
                                    ? 'Syncing...'
                                    : 'Sync Now',
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          TextButton(
                            onPressed: () => context.go('/purchases'),
                            child: const Text('View Queue'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (_error != null) ...[
              Card(
                color: const Color(0xFFFEF2F2),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    _error!,
                    style: const TextStyle(color: MasqTheme.red600, fontSize: 13),
                  ),
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (_loading && summary == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 40),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (summary != null) ...[
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                childAspectRatio: 1.55,
                children: [
                  _MetricTile(
                    label: "Today's Purchases",
                    value: '${summary.todaysPurchases}',
                    sub: 'INR ${summary.todaysPurchaseValue}',
                  ),
                  _MetricTile(
                    label: 'Pending Tasks',
                    value: '${summary.pendingTasks}',
                    sub:
                        '${summary.pendingVerifications} KYC · ${summary.pendingApprovals} Appr',
                    accent: MasqTheme.amber600,
                  ),
                  _MetricTile(
                    label: 'Completed Transactions',
                    value: '${summary.completedTransactions}',
                    sub: 'Verified & saved on server',
                    accent: MasqTheme.emerald600,
                  ),
                  _MetricTile(
                    label: 'Unread Alerts',
                    value: '${summary.unreadNotifications}',
                    sub: '${summary.draftCount} server drafts',
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => context.push('/sellers/new'),
                      icon: const Icon(Icons.person_add_alt_1_outlined),
                      label: const Text('Register Seller'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => context.go('/purchases'),
                      icon: const Icon(Icons.history),
                      label: const Text('History'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              const Text(
                'Recent Purchases',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              if (summary.recentPurchases.isEmpty)
                const Card(
                  child: Padding(
                    padding: EdgeInsets.all(16),
                    child: Text(
                      'No recent purchase transactions found.',
                      style: TextStyle(color: MasqTheme.slate500, fontSize: 13),
                    ),
                  ),
                )
              else
                ...summary.recentPurchases.map(
                  (p) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Card(
                      child: ListTile(
                        onTap: () => context.push('/purchases/${p.id}'),
                        title: Text(
                          p.transactionNumber,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                        subtitle: Text(
                          '${p.sellerName} · ${p.deviceCount} device(s)',
                          style: const TextStyle(fontSize: 12),
                        ),
                        trailing: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              'INR ${p.totalAmount}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 13,
                              ),
                            ),
                            Text(
                              p.status,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: p.status == 'COMPLETED'
                                    ? MasqTheme.emerald600
                                    : MasqTheme.amber600,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  final String label;
  final String value;
  final String sub;
  final Color accent;

  const _MetricTile({
    required this.label,
    required this.value,
    required this.sub,
    this.accent = MasqTheme.slate900,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: MasqTheme.slate500,
              ),
            ),
            Text(
              value,
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: accent,
              ),
            ),
            Text(
              sub,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 11, color: MasqTheme.slate700),
            ),
          ],
        ),
      ),
    );
  }
}
