import 'package:permission_handler/permission_handler.dart';

class AndroidPermissionSnapshot {
  final bool cameraGranted;
  final bool notificationsGranted;

  const AndroidPermissionSnapshot({
    required this.cameraGranted,
    required this.notificationsGranted,
  });
}

class PermissionService {
  PermissionService._();

  static Future<bool> ensureCameraPermission() async {
    final status = await Permission.camera.status;
    if (status.isGranted) return true;
    final requested = await Permission.camera.request();
    return requested.isGranted;
  }

  static Future<bool> ensureNotificationPermission() async {
    final status = await Permission.notification.status;
    if (status.isGranted) return true;
    final requested = await Permission.notification.request();
    return requested.isGranted;
  }

  static Future<AndroidPermissionSnapshot> checkSnapshot() async {
    final cam = await Permission.camera.isGranted;
    final notif = await Permission.notification.isGranted;
    return AndroidPermissionSnapshot(
      cameraGranted: cam,
      notificationsGranted: notif,
    );
  }

  static Future<void> openAppSettingsPage() async {
    await openAppSettings();
  }
}
