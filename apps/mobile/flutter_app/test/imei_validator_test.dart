import 'package:flutter_test/flutter_test.dart';
import 'package:masq_trading_employee/core/luhn_validator.dart';

void main() {
  group('ImeiLuhnValidator', () {
    test('accepts a valid 15-digit Luhn IMEI', () {
      final result = ImeiLuhnValidator.validate('356938035643809');
      expect(result.isFormatValid, isTrue);
      expect(result.isLuhnValid, isTrue);
      expect(result.error, isNull);
    });

    test('rejects an invalid Luhn check digit', () {
      final result = ImeiLuhnValidator.validate('356938035643801');
      expect(result.isFormatValid, isTrue);
      expect(result.isLuhnValid, isFalse);
      expect(result.error, contains('Luhn'));
    });

    test('rejects non-15-digit inputs', () {
      final result = ImeiLuhnValidator.validate('123456789');
      expect(result.isFormatValid, isFalse);
      expect(result.isLuhnValid, isFalse);
    });

    test('extracts Luhn-valid IMEI candidates first from OCR text', () {
      const ocrText = '''
        Model A2894
        IMEI 1: 3569 3803 5643 809
        Invalid Ref: 111122223333445
        Serial: C02XYZ1234
      ''';
      final candidates = ImeiLuhnValidator.extractImeiCandidatesFromOcr(ocrText);
      expect(candidates.first, '356938035643809');
    });
  });
}
