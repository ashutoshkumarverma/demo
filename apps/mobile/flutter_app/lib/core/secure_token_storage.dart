import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class StoredSessionTokens {
  final String accessToken;
  final String refreshToken;
  final String expiresAt;

  const StoredSessionTokens({
    required this.accessToken,
    required this.refreshToken,
    required this.expiresAt,
  });

  Map<String, dynamic> toJson() => {
        'accessToken': accessToken,
        'refreshToken': refreshToken,
        'expiresAt': expiresAt,
      };

  factory StoredSessionTokens.fromJson(Map<String, dynamic> json) {
    return StoredSessionTokens(
      accessToken: (json['accessToken'] as String?) ?? '',
      refreshToken: (json['refreshToken'] as String?) ?? '',
      expiresAt: (json['expiresAt'] as String?) ?? '',
    );
  }
}

class SecureTokenStorage {
  static const _keyTokens = 'masq_employee_tokens_v1';
  static const _keyApiBaseUrl = 'masq_api_base_url_v1';
  static const _keyCompressionQuality = 'masq_img_quality_v1';
  static const _keyFcmToken = 'masq_fcm_token_v1';

  final FlutterSecureStorage _storage;

  SecureTokenStorage({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
            );

  Future<void> saveTokens(StoredSessionTokens tokens) async {
    await _storage.write(key: _keyTokens, value: jsonEncode(tokens.toJson()));
  }

  Future<StoredSessionTokens?> readTokens() async {
    final raw = await _storage.read(key: _keyTokens);
    if (raw == null || raw.isEmpty) return null;
    try {
      final parsed = jsonDecode(raw) as Map<String, dynamic>;
      final tokens = StoredSessionTokens.fromJson(parsed);
      if (tokens.accessToken.isEmpty || tokens.refreshToken.isEmpty) {
        return null;
      }
      return tokens;
    } catch (_) {
      return null;
    }
  }

  Future<void> clearTokens() async {
    await _storage.delete(key: _keyTokens);
  }

  Future<void> saveBaseUrl(String url) async {
    await _storage.write(key: _keyApiBaseUrl, value: url.trim());
  }

  Future<String?> readBaseUrl() async {
    return _storage.read(key: _keyApiBaseUrl);
  }

  Future<void> saveCompressionQuality(int quality) async {
    await _storage.write(key: _keyCompressionQuality, value: quality.toString());
  }

  Future<int?> readCompressionQuality() async {
    final raw = await _storage.read(key: _keyCompressionQuality);
    return raw == null ? null : int.tryParse(raw);
  }

  Future<void> saveFcmToken(String token) async {
    await _storage.write(key: _keyFcmToken, value: token);
  }

  Future<String?> readFcmToken() async {
    return _storage.read(key: _keyFcmToken);
  }
}
