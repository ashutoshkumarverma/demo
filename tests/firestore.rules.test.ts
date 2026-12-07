import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Firestore Security Rules & Blueprint Integrity', () => {
  const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const draftRulesPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

  it('has a valid firebase-blueprint.json matching all core collections', () => {
    const raw = fs.readFileSync(blueprintPath, 'utf8');
    const blueprint = JSON.parse(raw) as {
      entities: Record<string, unknown>;
      firestore: Record<string, unknown>;
    };
    const paths = Object.keys(blueprint.firestore);
    expect(paths).toContain('/admins/{adminUid}');
    expect(paths).toContain('/users/{userId}');
    expect(paths).toContain('/sellers/{sellerId}');
    expect(paths).toContain('/sellers/{sellerId}/verifications/{verificationId}');
    expect(paths).toContain('/brands/{brandId}');
    expect(paths).toContain('/brands/{brandId}/models/{modelId}');
    expect(paths).toContain('/purchases/{purchaseId}');
    expect(paths).toContain('/purchases/{purchaseId}/items/{itemId}');
    expect(paths).toContain('/delivery_challans/{challanId}');
    expect(paths).toContain('/company_settings/{settingKey}');
    expect(paths).toContain('/notifications/{notificationId}');
    expect(paths).toContain('/audit_logs/{logId}');
  });

  it('enforces default-deny, email_verified, terminal state locking, and immutable audit logs in rules', () => {
    const targetPath = fs.existsSync(rulesPath) ? rulesPath : draftRulesPath;
    const rules = fs.readFileSync(targetPath, 'utf8');
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain('match /{document=**} {\n      allow read, write: if false;\n    }');
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain("allow update: if false;");
    expect(rules).toContain("allow delete: if false;");
    expect(rules).toContain('isValidPurchase(');
    expect(rules).toContain('isValidId(');
  });
});
