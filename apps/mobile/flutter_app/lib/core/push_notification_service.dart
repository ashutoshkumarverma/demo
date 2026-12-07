import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'secure_token_storage.dart';

class PushNotificationService {
  final SecureTokenStorage tokenStorage;
  bool _initialized = false;

  PushNotificationService({required this.tokenStorage});

  bool get isInitialized => _initialized;

  Future<String?> initializeSafely({
    void Function(String title, String body)? onForegroundMessage,
  }) async {
    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp();
      }
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        await tokenStorage.saveFcmToken(token);
      }

      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        final notif = message.notification;
        if (notif != null && onForegroundMessage != null) {
          onForegroundMessage(
            notif.title ?? 'MAS Q TRADING Alert',
            notif.body ?? '',
          );
        }
      });

      _initialized = true;
      return token;
    } catch (_) {
      // Gracefully falls back when google-services.json is not bundled in local/test builds.
      _initialized = false;
      return null;
    }
  }
}
