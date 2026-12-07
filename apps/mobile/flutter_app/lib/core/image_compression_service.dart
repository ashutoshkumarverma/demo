import 'dart:convert';
import 'dart:io';
import 'package:flutter_image_compress/flutter_image_compress.dart';

class CompressedImageResult {
  final String fileName;
  final String mimeType;
  final String base64Data;
  final int compressedBytes;

  const CompressedImageResult({
    required this.fileName,
    required this.mimeType,
    required this.base64Data,
    required this.compressedBytes,
  });
}

class ImageCompressionService {
  ImageCompressionService._();

  static Future<CompressedImageResult> compressFile(
    String filePath, {
    int quality = 78,
    int maxDimension = 1600,
  }) async {
    final file = File(filePath);
    final rawBytes = await file.readAsBytes();
    final compressed = await FlutterImageCompress.compressWithList(
      rawBytes,
      minWidth: maxDimension,
      minHeight: maxDimension,
      quality: quality.clamp(40, 95),
      format: CompressFormat.jpeg,
    );

    final effectiveBytes = compressed.isNotEmpty ? compressed : rawBytes;
    final name = file.uri.pathSegments.isNotEmpty
        ? '${file.uri.pathSegments.last.split('.').first}.jpg'
        : 'device_capture.jpg';

    return CompressedImageResult(
      fileName: name,
      mimeType: 'image/jpeg',
      base64Data: base64Encode(effectiveBytes),
      compressedBytes: effectiveBytes.length,
    );
  }
}
