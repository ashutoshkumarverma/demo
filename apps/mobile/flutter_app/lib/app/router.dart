import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../features/account/account_screens.dart';
import '../features/auth/auth_screens.dart';
import '../features/home/home_dashboard_screen.dart';
import '../features/purchases/purchase_history_screens.dart';
import '../features/purchases/purchase_wizard_screen.dart';
import '../features/sellers/seller_screens.dart';
import 'providers.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final authState = ref.watch(authControllerProvider);

  return GoRouter(
    initialLocation: '/splash',
    redirect: (BuildContext context, GoRouterState state) {
      final loc = state.matchedLocation;
      if (!authState.initialized) {
        return loc == '/splash' ? null : '/splash';
      }

      const publicRoutes = {'/login', '/otp', '/forgot-password'};
      if (!authState.isAuthenticated) {
        return publicRoutes.contains(loc) ? null : '/login';
      }

      if (loc == '/splash' || publicRoutes.contains(loc)) {
        return '/home';
      }
      return null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const SplashScreen()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/otp', builder: (_, __) => const OtpVerificationScreen()),
      GoRoute(
        path: '/forgot-password',
        builder: (_, __) => const ForgotPasswordScreen(),
      ),
      GoRoute(path: '/home', builder: (_, __) => const HomeDashboardScreen()),
      GoRoute(path: '/sellers', builder: (_, __) => const SellerListScreen()),
      GoRoute(
        path: '/sellers/new',
        builder: (_, __) => const NewSellerRegistrationScreen(),
      ),
      GoRoute(
        path: '/sellers/:id',
        builder: (_, state) =>
            SellerProfileScreen(sellerId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/sellers/:id/kyc',
        builder: (_, state) =>
            KycVerificationScreen(sellerId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/purchase/new',
        builder: (_, __) => const NewPurchaseWizardScreen(),
      ),
      GoRoute(
        path: '/purchases',
        builder: (_, __) => const PurchaseHistoryScreen(),
      ),
      GoRoute(
        path: '/purchases/:id',
        builder: (_, state) =>
            PurchaseDetailScreen(purchaseId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/purchases/:id/receipt',
        builder: (_, state) =>
            ReceiptPreviewScreen(purchaseId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/purchases/:id/challan',
        builder: (_, state) =>
            ChallanGenerationScreen(purchaseId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/notifications',
        builder: (_, __) => const NotificationsScreen(),
      ),
      GoRoute(
        path: '/profile',
        builder: (_, __) => const EmployeeProfileScreen(),
      ),
      GoRoute(path: '/settings', builder: (_, __) => const SettingsScreen()),
    ],
  );
});
