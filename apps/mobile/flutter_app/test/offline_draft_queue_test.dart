import 'package:flutter_test/flutter_test.dart';
import 'package:masq_trading_employee/core/offline_draft_queue.dart';

void main() {
  group('OfflinePurchaseDraft safety invariants', () {
    test('offline queued draft never reports as completed purchase', () {
      const draft = OfflinePurchaseDraft(
        localQueueId: 'off_1',
        idempotencyKey: 'pur_idem_1',
        sellerId: 'sel_1',
        sellerName: 'Ramesh Traders',
        paymentMethod: 'CASH',
        adjustmentAmount: 0,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Ramesh',
        submitMode: 'SUBMIT',
        devices: [],
        createdAtIso: '2026-12-07T10:00:00Z',
        totalAmount: 24000,
      );

      expect(draft.isCompletedPurchase, isFalse);
      expect(draft.displayStatusLabel, 'OFFLINE QUEUED · NOT COMPLETED');
    });

    test('json round-trip preserves sync failure state cleanly', () {
      const original = OfflinePurchaseDraft(
        localQueueId: 'off_2',
        idempotencyKey: 'pur_idem_2',
        sellerId: 'sel_2',
        sellerName: 'Kerala Phones',
        paymentMethod: 'UPI',
        adjustmentAmount: 500,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Arun',
        submitMode: 'SUBMIT',
        devices: [],
        syncStatus: OfflineSyncStatus.syncFailed,
        lastSyncError: 'Network timeout',
        createdAtIso: '2026-12-07T10:05:00Z',
        totalAmount: 31500,
      );

      final decoded = OfflinePurchaseDraft.fromJson(original.toJson());
      expect(decoded.localQueueId, 'off_2');
      expect(decoded.syncStatus, OfflineSyncStatus.syncFailed);
      expect(decoded.displayStatusLabel, 'SYNC ATTENTION NEEDED');
      expect(decoded.isCompletedPurchase, isFalse);
    });
  });
}
