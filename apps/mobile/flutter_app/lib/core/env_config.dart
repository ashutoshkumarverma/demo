class EnvConfig {
  EnvConfig._();

  static const String defaultBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://ais-dev-gi77fwyyrync24nd4t5c2w-1028122831574.asia-east1.run.app',
  );

  static const String appEnvironment = String.fromEnvironment(
    'APP_ENV',
    defaultValue: 'staging',
  );

  static const int maxImageUploadBytes = 5 * 1024 * 1024;
  static const int defaultCompressionQuality = 78;

  static bool isValidApiUrl(String raw) {
    final uri = Uri.tryParse(raw.trim());
    if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
      return false;
    }
    if (uri.scheme == 'https') {
      return true;
    }
    // Plaintext HTTP allowed only for local emulator/localhost development.
    return uri.scheme == 'http' &&
        (uri.host == '10.0.2.2' ||
            uri.host == 'localhost' ||
            uri.host == '127.0.0.1');
  }
}
