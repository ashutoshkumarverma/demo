import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'providers.dart';
import 'router.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ProviderScope(child: MasqEmployeeApp()));
}

class MasqEmployeeApp extends ConsumerStatefulWidget {
  const MasqEmployeeApp({super.key});

  @override
  ConsumerState<MasqEmployeeApp> createState() => _MasqEmployeeAppState();
}

class _MasqEmployeeAppState extends ConsumerState<MasqEmployeeApp> {
  @override
  void initState() {
    super.initState();
    Future.microtask(
      () => ref.read(authControllerProvider.notifier).initialize(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final router = ref.watch(routerProvider);
    return MaterialApp.router(
      title: 'MAS Q TRADING Employee',
      debugShowCheckedModeBanner: false,
      theme: MasqTheme.lightTheme(),
      routerConfig: router,
    );
  }
}
