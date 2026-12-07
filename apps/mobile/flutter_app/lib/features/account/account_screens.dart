import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/env_config.dart';
import '../../core/permission_service.dart';
import '../../data/models/app_models.dart';
import '../home/home_dashboard_screen.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  List<AppNotificationModel> _items = [];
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
      final rows =
          await ref.read(notificationsRepositoryProvider).listNotifications();
      if (mounted) {
        setState(() {
          _items = rows;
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

  Future<void> _markAllRead() async {
    await ref.read(notificationsRepositoryProvider).markAllRead();
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          TextButton(
            onPressed: _markAllRead,
            child: const Text(
              'Mark All Read',
              style: TextStyle(color: Colors.white),
            ),
          ),
        ],
      ),
      bottomNavigationBar: const MasqBottomNav(currentIndex: 3),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _items.isEmpty
                      ? const Center(child: Text('No notifications yet.'))
                      : ListView.builder(
                          padding: const EdgeInsets.all(14),
                          itemCount: _items.length,
                          itemBuilder: (_, i) {
                            final n = _items[i];
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Card(
                                color: n.isRead
                                    ? Colors.white
                                    : const Color(0xFFFFFBEB),
                                child: ListTile(
                                  onTap: () async {
                                    if (!n.isRead) {
                                      await ref
                                          .read(notificationsRepositoryProvider)
                                          .markRead(n.id);
                                      await _load();
                                    }
                                  },
                                  title: Text(
                                    n.title,
                                    style: TextStyle(
                                      fontWeight: n.isRead
                                          ? FontWeight.w500
                                          : FontWeight.w700,
                                    ),
                                  ),
                                  subtitle: Text(n.message),
                                  trailing: n.isRead
                                      ? null
                                      : const Icon(
                                          Icons.circle,
                                          size: 10,
                                          color: MasqTheme.amber600,
                                        ),
                                ),
                              ),
                            );
                          },
                        ),
                ),
    );
  }
}

class EmployeeProfileScreen extends ConsumerWidget {
  const EmployeeProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Employee Profile'),
        actions: [
          IconButton(
            onPressed: () => context.push('/settings'),
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      bottomNavigationBar: const MasqBottomNav(currentIndex: 4),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    user?.fullName ?? '-',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text('Employee Code: ${user?.employeeCode ?? '-'}'),
                  Text('Branch: ${user?.branchName ?? '-'}'),
                  Text('Email: ${user?.email ?? '-'}'),
                  Text('Phone: ${user?.phone ?? '-'}'),
                  Text(
                    'Max Purchase Limit: INR ${user?.maxPurchaseLimit ?? '0.00'}',
                  ),
                  const SizedBox(height: 8),
                  Text('Roles: ${user?.roles.join(', ') ?? '-'}'),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => context.push('/settings'),
            icon: const Icon(Icons.tune),
            label: const Text('App Settings & Permissions'),
          ),
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: () async {
              await ref.read(authControllerProvider.notifier).logout();
              if (context.mounted) context.go('/login');
            },
            icon: const Icon(Icons.logout),
            label: const Text('Sign Out Securely'),
          ),
        ],
      ),
    );
  }
}

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  final _apiUrlCtrl = TextEditingController();
  double _quality = EnvConfig.defaultCompressionQuality.toDouble();
  AndroidPermissionSnapshot? _perms;
  String? _status;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _apiUrlCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final storage = ref.read(secureTokenStorageProvider);
    final savedUrl = await storage.readBaseUrl();
    final savedQuality = await storage.readCompressionQuality();
    final snap = await PermissionService.checkSnapshot();
    if (mounted) {
      setState(() {
        _apiUrlCtrl.text = savedUrl ?? ref.read(apiClientProvider).baseUrl;
        _quality = (savedQuality ?? EnvConfig.defaultCompressionQuality).toDouble();
        _perms = snap;
      });
    }
  }

  Future<void> _saveSettings() async {
    final url = _apiUrlCtrl.text.trim();
    if (!EnvConfig.isValidApiUrl(url)) {
      setState(
        () => _status =
            'Enter a valid HTTPS server URL (or localhost/10.0.2.2 HTTP for local dev).',
      );
      return;
    }
    final storage = ref.read(secureTokenStorageProvider);
    await storage.saveBaseUrl(url);
    await storage.saveCompressionQuality(_quality.round());
    ref.read(apiClientProvider).updateBaseUrl(url);
    setState(() => _status = 'Settings saved securely.');
  }

  @override
  Widget build(BuildContext context) {
    final offlineState = ref.watch(offlineDraftQueueProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_status != null) ...[
            Card(
              color: const Color(0xFFECFDF5),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Text(_status!),
              ),
            ),
            const SizedBox(height: 12),
          ],
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Server & Image Compression',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _apiUrlCtrl,
                    decoration: const InputDecoration(labelText: 'API Base URL'),
                  ),
                  const SizedBox(height: 14),
                  Text('JPEG Compression Quality: ${_quality.round()}%'),
                  Slider(
                    value: _quality,
                    min: 40,
                    max: 95,
                    divisions: 11,
                    onChanged: (v) => setState(() => _quality = v),
                  ),
                  FilledButton(
                    onPressed: _saveSettings,
                    child: const Text('Save Settings'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Android Permissions',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Camera: ${(_perms?.cameraGranted ?? false) ? 'Granted' : 'Not Granted'}',
                  ),
                  Text(
                    'Notifications: ${(_perms?.notificationsGranted ?? false) ? 'Granted' : 'Not Granted'}',
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton(
                    onPressed: PermissionService.openAppSettingsPage,
                    child: const Text('Open Android App Permissions'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: offlineState.syncing
                ? null
                : () => ref
                    .read(offlineDraftQueueProvider.notifier)
                    .syncPendingDrafts(),
            icon: const Icon(Icons.sync),
            label: Text(
              'Sync Offline Drafts (${offlineState.drafts.length} queued)',
            ),
          ),
        ],
      ),
    );
  }
}
