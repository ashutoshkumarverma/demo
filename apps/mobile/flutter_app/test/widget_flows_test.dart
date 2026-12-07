import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:masq_trading_employee/app/providers.dart';
import 'package:masq_trading_employee/core/dio_client.dart';
import 'package:masq_trading_employee/core/offline_draft_queue.dart';
import 'package:masq_trading_employee/core/push_notification_service.dart';
import 'package:masq_trading_employee/core/secure_token_storage.dart';
import 'package:masq_trading_employee/data/models/app_models.dart';
import 'package:masq_trading_employee/data/repositories/api_repositories.dart';
import 'package:masq_trading_employee/features/auth/auth_screens.dart';
import 'package:masq_trading_employee/features/home/home_dashboard_screen.dart';

class _MockAuthRepo extends Mock implements AuthRepository {}
class _MockStorage extends Mock implements SecureTokenStorage {}
class _MockApiClient extends Mock implements ApiClient {}
class _MockPushService extends Mock implements PushNotificationService {}
class _MockPurchasesRepo extends Mock implements PurchasesRepository {}
class _MockSellersRepo extends Mock implements SellersRepository {}
class _MockQueueStore extends Mock implements OfflineDraftQueueStore {}

void main() {
  testWidgets('LoginScreen validates empty credentials and hides OTP when disabled', (tester) async {
    final authRepo = _MockAuthRepo();
    final storage = _MockStorage();
    final apiClient = _MockApiClient();
    final pushService = _MockPushService();

    when(() => storage.readBaseUrl()).thenAnswer((_) async => null);
    when(() => storage.readTokens()).thenAnswer((_) async => null);
    when(() => pushService.initializeSafely()).thenAnswer((_) async {});
    when(() => authRepo.getBootstrapStatus()).thenAnswer(
      (_) async => const AuthBootstrapStatus(
        needsAdminSetup: false,
        otpConfigured: false,
        passwordAuthEnabled: true,
      ),
    );

    final controller = AuthController(
      authRepo: authRepo,
      storage: storage,
      apiClient: apiClient,
      pushService: pushService,
    );
    await controller.initialize();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authControllerProvider.overrideWith((_) => controller),
        ],
        child: const MaterialApp(home: LoginScreen()),
      ),
    );

    expect(find.text('Employee Sign In'), findsOneWidget);
    expect(find.text('Use OTP Login'), findsNothing);

    await tester.tap(find.text('Sign In'));
    await tester.pump();
    expect(find.text('Enter your work email or mobile number'), findsOneWidget);
  });

  testWidgets('HomeDashboardScreen displays KPI metrics and offline queue warning', (tester) async {
    final purchasesRepo = _MockPurchasesRepo();
    final queueStore = _MockQueueStore();

    when(() => queueStore.loadDrafts()).thenAnswer(
      (_) async => [
        const OfflinePurchaseDraft(
          localQueueId: 'off_test',
          idempotencyKey: 'idem_test',
          sellerId: 'sel_1',
          sellerName: 'Suresh Mobile',
          paymentMethod: 'CASH',
          adjustmentAmount: 0,
          declarationConfirmed: true,
          termsAccepted: true,
          sellerReviewedCompleteText: true,
          acceptedByName: 'Suresh',
          submitMode: 'SUBMIT',
          devices: [],
          createdAtIso: '2026-12-07T09:00:00Z',
          totalAmount: 18500,
        ),
      ],
    );
    when(() => purchasesRepo.fetchDashboardSummary()).thenAnswer(
      (_) async => const EmployeeDashboardSummary(
        todaysPurchases: 3,
        todaysPurchaseValue: '45000.00',
        pendingTasks: 2,
        pendingApprovals: 1,
        pendingVerifications: 1,
        draftCount: 0,
        completedTransactions: 14,
        unreadNotifications: 1,
        recentPurchases: [],
      ),
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          purchasesRepositoryProvider.overrideWithValue(purchasesRepo),
          offlineDraftQueueStoreProvider.overrideWithValue(queueStore),
        ],
        child: const MaterialApp(home: HomeDashboardScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text("Today's Purchases"), findsOneWidget);
    expect(find.text('Pending Tasks'), findsOneWidget);
    expect(find.text('Completed Transactions'), findsOneWidget);
    expect(find.text('1 Offline Draft(s) Queued — Not Completed'), findsOneWidget);
    expect(find.text('New Mobile Purchase (10-Step)'), findsOneWidget);
  });
}
