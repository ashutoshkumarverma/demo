class ImeiValidationResult {
  final String normalized;
  final bool isFormatValid;
  final bool isLuhnValid;
  final String? error;

  const ImeiValidationResult({
    required this.normalized,
    required this.isFormatValid,
    required this.isLuhnValid,
    this.error,
  });
}

class ImeiLuhnValidator {
  ImeiLuhnValidator._();

  static String normalizeDigits(String raw) {
    return raw.replaceAll(RegExp(r'\D'), '');
  }

  static ImeiValidationResult validate(String raw) {
    final normalized = normalizeDigits(raw);
    if (normalized.length != 15) {
      return ImeiValidationResult(
        normalized: normalized,
        isFormatValid: false,
        isLuhnValid: false,
        error: 'IMEI must contain exactly 15 numeric digits.',
      );
    }

    var sum = 0;
    for (var i = 0; i < 15; i++) {
      var digit = int.parse(normalized[i]);
      if (i.isOdd) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }
      sum += digit;
    }

    final valid = sum % 10 == 0;
    return ImeiValidationResult(
      normalized: normalized,
      isFormatValid: true,
      isLuhnValid: valid,
      error: valid ? null : 'IMEI failed Luhn check digit verification.',
    );
  }

  /// Extracts unique 15-digit IMEI candidates from camera barcode or OCR text,
  /// prioritizing Luhn-valid numbers first.
  static List<String> extractImeiCandidatesFromOcr(String rawText) {
    final matches = RegExp(r'(?:\d[\s\-]?){14}\d').allMatches(rawText);
    final seen = <String>{};
    final validList = <String>[];
    final otherList = <String>[];

    for (final m in matches) {
      final candidate = normalizeDigits(m.group(0) ?? '');
      if (candidate.length != 15 || !seen.add(candidate)) continue;
      if (validate(candidate).isLuhnValid) {
        validList.add(candidate);
      } else {
        otherList.add(candidate);
      }
    }
    return [...validList, ...otherList];
  }
}
