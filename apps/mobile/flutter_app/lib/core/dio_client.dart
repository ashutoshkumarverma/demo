import 'dart:async';
import 'package:dio/dio.dart';
import 'env_config.dart';
import 'secure_token_storage.dart';

class ApiException implements Exception {
  final String code;
  final String message;
  final int? statusCode;
  final bool isNetworkError;

  const ApiException({
    required this.code,
    required this.message,
    this.statusCode,
    this.isNetworkError = false,
  });

  @override
  String toString() => message;
}

class ApiClient {
  final SecureTokenStorage tokenStorage;
  final void Function()? onSessionExpired;
  late final Dio dio;

  Future<StoredSessionTokens?>? _refreshInFlight;
  String _baseUrl;

  ApiClient({
    required this.tokenStorage,
    String? initialBaseUrl,
    this.onSessionExpired,
  }) : _baseUrl = initialBaseUrl ?? EnvConfig.defaultBaseUrl {
    dio = Dio(
      BaseOptions(
        baseUrl: _baseUrl,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 30),
        sendTimeout: const Duration(seconds: 30),
        headers: const {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
      ),
    );

    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          options.baseUrl = _baseUrl;
          final tokens = await tokenStorage.readTokens();
          if (tokens != null &&
              tokens.accessToken.isNotEmpty &&
              !options.path.endsWith('/auth/login') &&
              !options.path.endsWith('/auth/refresh')) {
            options.headers['Authorization'] = 'Bearer ${tokens.accessToken}';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final status = error.response?.statusCode;
          final requestOptions = error.requestOptions;
          final isAuthEndpoint = requestOptions.path.contains('/auth/login') ||
              requestOptions.path.contains('/auth/refresh');

          if (status == 401 &&
              !isAuthEndpoint &&
              requestOptions.extra['retried'] != true) {
            final refreshed = await _refreshSingleFlight();
            if (refreshed != null) {
              requestOptions.extra['retried'] = true;
              requestOptions.headers['Authorization'] =
                  'Bearer ${refreshed.accessToken}';
              try {
                final retryResponse = await dio.fetch<dynamic>(requestOptions);
                handler.resolve(retryResponse);
                return;
              } on DioException catch (retryErr) {
                handler.next(retryErr);
                return;
              }
            } else {
              await tokenStorage.clearTokens();
              onSessionExpired?.call();
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  String get baseUrl => _baseUrl;

  void updateBaseUrl(String nextUrl) {
    final trimmed = nextUrl.trim().replaceAll(RegExp(r'/+$'), '');
    if (EnvConfig.isValidApiUrl(trimmed)) {
      _baseUrl = trimmed;
      dio.options.baseUrl = trimmed;
    }
  }

  Future<StoredSessionTokens?> _refreshSingleFlight() async {
    if (_refreshInFlight != null) {
      return _refreshInFlight;
    }
    final completer = Completer<StoredSessionTokens?>();
    _refreshInFlight = completer.future;
    try {
      final current = await tokenStorage.readTokens();
      if (current == null || current.refreshToken.isEmpty) {
        completer.complete(null);
        return null;
      }
      final refreshDio = Dio(
        BaseOptions(
          baseUrl: _baseUrl,
          connectTimeout: const Duration(seconds: 12),
          receiveTimeout: const Duration(seconds: 15),
        ),
      );
      final resp = await refreshDio.post<Map<String, dynamic>>(
        '/api/v1/auth/refresh',
        data: {'refreshToken': current.refreshToken},
      );
      final body = resp.data;
      if (body != null && body['success'] == true && body['data'] is Map) {
        final data = body['data'] as Map<String, dynamic>;
        final next = StoredSessionTokens(
          accessToken: (data['accessToken'] as String?) ?? '',
          refreshToken: (data['refreshToken'] as String?) ?? '',
          expiresAt: (data['expiresAt'] as String?) ?? '',
        );
        await tokenStorage.saveTokens(next);
        completer.complete(next);
        return next;
      }
      completer.complete(null);
      return null;
    } catch (_) {
      completer.complete(null);
      return null;
    } finally {
      _refreshInFlight = null;
    }
  }

  Future<T> request<T>({
    required String path,
    String method = 'GET',
    Object? data,
    Map<String, dynamic>? queryParameters,
    required T Function(dynamic json) parser,
  }) async {
    try {
      final response = await dio.request<Map<String, dynamic>>(
        path,
        data: data,
        queryParameters: queryParameters,
        options: Options(method: method),
      );
      final body = response.data;
      if (body == null) {
        throw const ApiException(
          code: 'EMPTY_RESPONSE',
          message: 'Server returned an empty response.',
        );
      }
      if (body['success'] != true) {
        final err = body['error'] as Map<String, dynamic>? ?? {};
        throw ApiException(
          code: (err['code'] as String?) ?? 'API_ERROR',
          message: (err['message'] as String?) ?? 'Request failed.',
          statusCode: response.statusCode,
        );
      }
      return parser(body['data']);
    } on DioException catch (e) {
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.connectionError) {
        throw const ApiException(
          code: 'NETWORK_UNAVAILABLE',
          message: 'No internet connection or server unreachable. You can queue drafts offline.',
          isNetworkError: true,
        );
      }
      final respData = e.response?.data;
      if (respData is Map<String, dynamic> && respData['error'] is Map) {
        final err = respData['error'] as Map<String, dynamic>;
        throw ApiException(
          code: (err['code'] as String?) ?? 'HTTP_${e.response?.statusCode ?? 500}',
          message: (err['message'] as String?) ?? 'Server rejected the request.',
          statusCode: e.response?.statusCode,
        );
      }
      throw ApiException(
        code: 'HTTP_${e.response?.statusCode ?? 500}',
        message: e.message ?? 'Unexpected network error.',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<List<int>> downloadBytes(String urlOrPath) async {
    try {
      final res = await dio.get<List<int>>(
        urlOrPath,
        options: Options(responseType: ResponseType.bytes),
      );
      return res.data ?? <int>[];
    } on DioException catch (e) {
      throw ApiException(
        code: 'DOWNLOAD_FAILED',
        message: e.message ?? 'Unable to download document.',
        statusCode: e.response?.statusCode,
        isNetworkError: e.type == DioExceptionType.connectionError,
      );
    }
  }
}
