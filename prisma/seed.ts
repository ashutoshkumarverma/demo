import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

process.env.DATABASE_URL ||= 'file:./dev.db';
const prisma = new PrismaClient();

const SYSTEM_ROLES = [
  { code: 'SUPER_ADMIN', name: 'Super Admin', description: 'Unrestricted system owner access including DB restore' },
  { code: 'ADMIN', name: 'Admin', description: 'Manages KYC verification, approvals, catalog, challans, and reports' },
  { code: 'PURCHASE_EXECUTIVE', name: 'Purchase Executive', description: 'Field buyer for seller registration, KYC capture, IMEI scan, and purchases' },
  { code: 'ACCOUNTANT', name: 'Accountant', description: 'Financial reconciliation, purchase approvals audit, and exportable reports' },
  { code: 'READ_ONLY_STAFF', name: 'Read-only Staff', description: 'Read-only visibility into authorized catalog, sellers, and purchase records' },
  { code: 'SUPERVISOR', name: 'Branch Supervisor', description: 'Senior field buyer with elevated purchase limit and challan authority' },
  { code: 'EMPLOYEE', name: 'Field Purchase Executive', description: 'Legacy employee alias for field procurement' },
];

const SYSTEM_PERMISSIONS = [
  { code: 'employees:read', module: 'employees', description: 'View employee profiles' },
  { code: 'employees:manage', module: 'employees', description: 'Create, approve, suspend, and configure employees' },
  { code: 'roles:read', module: 'roles', description: 'View roles and permissions' },
  { code: 'roles:manage', module: 'roles', description: 'Assign roles and manage permissions' },
  { code: 'sellers:read', module: 'sellers', description: 'Search and view seller directory' },
  { code: 'sellers:write', module: 'sellers', description: 'Register and update sellers' },
  { code: 'sellers:block', module: 'sellers', description: 'Block or blacklist sellers' },
  { code: 'sellers:sensitive_read', module: 'sellers', description: 'View sensitive KYC verification details' },
  { code: 'kyc:capture', module: 'kyc', description: 'Capture KYC verification references and consents' },
  { code: 'kyc:verify', module: 'kyc', description: 'Approve, reject, or manually review seller KYC verifications' },
  { code: 'catalog:read', module: 'catalog', description: 'View mobile brands and models' },
  { code: 'catalog:manage', module: 'catalog', description: 'Manage brands, models, and condition reference pricing' },
  { code: 'purchases:create', module: 'purchases', description: 'Create and submit purchase transactions' },
  { code: 'purchases:adjust', module: 'purchases', description: 'Apply transaction-level price adjustments' },
  { code: 'purchases:read_own', module: 'purchases', description: 'View own purchase transactions' },
  { code: 'purchases:read_all', module: 'purchases', description: 'View all company purchase transactions' },
  { code: 'purchases:approve', module: 'purchases', description: 'Approve or reject pending purchases' },
  { code: 'purchases:void', module: 'purchases', description: 'Void completed purchases with audit reason' },
  { code: 'imei:override', module: 'imei', description: 'Authorize legitimate multi-record IMEI repurchase' },
  { code: 'challans:read', module: 'challans', description: 'View delivery challans' },
  { code: 'challans:manage', module: 'challans', description: 'Create, dispatch, and receive delivery challans' },
  { code: 'reports:read', module: 'reports', description: 'View and export procurement reports' },
  { code: 'documents:read', module: 'documents', description: 'Access protected document vault' },
  { code: 'documents:upload', module: 'documents', description: 'Upload validated documents and photos' },
  { code: 'settings:read', module: 'settings', description: 'View application settings' },
  { code: 'settings:manage', module: 'settings', description: 'Configure company settings, letterhead, and T&C' },
  { code: 'audit:read', module: 'audit', description: 'Inspect immutable audit logs' },
  { code: 'notifications:read', module: 'notifications', description: 'Read own notifications' },
  { code: 'backups:manage', module: 'backups', description: 'Trigger backups and perform guarded DB restore' },
];

const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  SUPER_ADMIN: SYSTEM_PERMISSIONS.map((p) => p.code),
  ADMIN: SYSTEM_PERMISSIONS.filter((p) => p.code !== 'backups:manage').map((p) => p.code),
  PURCHASE_EXECUTIVE: [
    'sellers:read',
    'sellers:write',
    'kyc:capture',
    'catalog:read',
    'purchases:create',
    'purchases:read_own',
    'challans:read',
    'documents:upload',
    'notifications:read',
  ],
  ACCOUNTANT: [
    'employees:read',
    'roles:read',
    'sellers:read',
    'sellers:sensitive_read',
    'catalog:read',
    'purchases:read_all',
    'challans:read',
    'reports:read',
    'documents:read',
    'settings:read',
    'audit:read',
    'notifications:read',
  ],
  READ_ONLY_STAFF: [
    'sellers:read',
    'catalog:read',
    'purchases:read_all',
    'challans:read',
    'notifications:read',
  ],
  SUPERVISOR: [
    'employees:read',
    'sellers:read',
    'sellers:write',
    'kyc:capture',
    'catalog:read',
    'purchases:create',
    'purchases:adjust',
    'purchases:read_own',
    'challans:read',
    'challans:manage',
    'documents:read',
    'documents:upload',
    'notifications:read',
  ],
  EMPLOYEE: [
    'sellers:read',
    'sellers:write',
    'kyc:capture',
    'catalog:read',
    'purchases:create',
    'purchases:read_own',
    'challans:read',
    'documents:upload',
    'notifications:read',
  ],
};

const STARTER_CATALOG: Array<{
  brand: string;
  slug: string;
  models: Array<{ name: string; storageSpec: string; ramSpec: string; priceA: string; priceB: string; priceC: string }>;
}> = [
  {
    brand: 'Apple',
    slug: 'apple',
    models: [
      { name: 'iPhone 13', storageSpec: '128GB', ramSpec: '4GB', priceA: '31000.00', priceB: '26500.00', priceC: '21000.00' },
      { name: 'iPhone 14 Pro', storageSpec: '256GB', ramSpec: '6GB', priceA: '56000.00', priceB: '49000.00', priceC: '40000.00' },
      { name: 'iPhone 15', storageSpec: '128GB', ramSpec: '6GB', priceA: '49000.00', priceB: '43000.00', priceC: '35000.00' },
    ],
  },
  {
    brand: 'Samsung',
    slug: 'samsung',
    models: [
      { name: 'Galaxy S23 Ultra', storageSpec: '256GB', ramSpec: '12GB', priceA: '52000.00', priceB: '45000.00', priceC: '36000.00' },
      { name: 'Galaxy S24', storageSpec: '256GB', ramSpec: '8GB', priceA: '44000.00', priceB: '38000.00', priceC: '30000.00' },
      { name: 'Galaxy A55 5G', storageSpec: '128GB', ramSpec: '8GB', priceA: '21000.00', priceB: '17500.00', priceC: '13500.00' },
    ],
  },
  {
    brand: 'OnePlus',
    slug: 'oneplus',
    models: [
      { name: 'OnePlus 12', storageSpec: '256GB', ramSpec: '12GB', priceA: '38000.00', priceB: '32500.00', priceC: '26000.00' },
      { name: 'OnePlus Nord CE 4', storageSpec: '128GB', ramSpec: '8GB', priceA: '14500.00', priceB: '12000.00', priceC: '9500.00' },
    ],
  },
];

export async function runSeed(client: PrismaClient = prisma) {
  // 1. Seed Roles & Permissions
  const roleMap = new Map<string, string>();
  for (const roleDef of SYSTEM_ROLES) {
    const role = await client.role.upsert({
      where: { code: roleDef.code },
      update: { name: roleDef.name, description: roleDef.description },
      create: roleDef,
    });
    roleMap.set(role.code, role.id);
  }

  const permMap = new Map<string, string>();
  for (const permDef of SYSTEM_PERMISSIONS) {
    const perm = await client.permission.upsert({
      where: { code: permDef.code },
      update: { module: permDef.module, description: permDef.description },
      create: permDef,
    });
    permMap.set(perm.code, perm.id);
  }

  for (const [roleCode, permCodes] of Object.entries(ROLE_PERMISSION_MAP)) {
    const roleId = roleMap.get(roleCode);
    if (!roleId) continue;
    for (const permCode of permCodes) {
      const permissionId = permMap.get(permCode);
      if (!permissionId) continue;
      await client.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  }

  // 2. Seed Company Settings
  const defaultSettings = [
    { settingKey: 'currency_code', category: 'GENERAL', settingValueJson: JSON.stringify('INR'), description: 'Default procurement currency' },
    { settingKey: 'currency_symbol', category: 'GENERAL', settingValueJson: JSON.stringify('₹'), description: 'Currency display symbol' },
    { settingKey: 'purchase_id_prefix', category: 'NUMBERING', settingValueJson: JSON.stringify('MQT-PUR'), description: 'Prefix for purchase transaction numbers' },
    { settingKey: 'challan_id_prefix', category: 'NUMBERING', settingValueJson: JSON.stringify('MQT-DC'), description: 'Prefix for delivery challan numbers' },
    { settingKey: 'receipt_id_prefix', category: 'NUMBERING', settingValueJson: JSON.stringify('MQT-RCP'), description: 'Prefix for purchase receipt numbers' },
    { settingKey: 'min_device_photos', category: 'PROCUREMENT', settingValueJson: JSON.stringify(2), description: 'Minimum photos required per device' },
    { settingKey: 'default_employee_limit', category: 'PROCUREMENT', settingValueJson: JSON.stringify(50000), description: 'Default auto-approval limit per transaction' },
    { settingKey: 'kyc_enforcement_mode', category: 'COMPLIANCE', settingValueJson: JSON.stringify('FLEXIBLE_KYC'), description: 'FLEXIBLE_KYC or STRICT_KYC' },
    { settingKey: 'kyc_retention_days', category: 'COMPLIANCE', settingValueJson: JSON.stringify(2555), description: 'Seller KYC retention period in days (7 years default)' },
    { settingKey: 'duplicate_imei_policy', category: 'COMPLIANCE', settingValueJson: JSON.stringify('ALLOW_ADMIN_OVERRIDE'), description: 'STRICT_BLOCK or ALLOW_ADMIN_OVERRIDE' },
    { settingKey: 'require_seller_signature', category: 'COMPLIANCE', settingValueJson: JSON.stringify(false), description: 'Global toggle requiring seller handwritten signature PNG on every agreement acceptance' },
  ];

  for (const s of defaultSettings) {
    await client.companySetting.upsert({
      where: { settingKey: s.settingKey },
      update: { category: s.category, settingValueJson: s.settingValueJson, description: s.description },
      create: s,
    });
  }

  // 3. Seed Default Letterhead Document Templates
  await client.documentTemplate.upsert({
    where: { templateCode: 'TPL-RECEIPT-DEFAULT' },
    update: {},
    create: {
      templateCode: 'TPL-RECEIPT-DEFAULT',
      name: 'MAS Q TRADING Standard Purchase Receipt',
      templateType: 'PURCHASE_RECEIPT',
      companyName: 'MAS Q TRADING',
      tagline: 'Used Mobile Procurement & Refurbishment Division',
      addressLine: 'Head Office — Commercial Electronics Hub',
      contactPhone: '+91-00000-00000',
      contactEmail: 'accounts@masqtrading.local',
      footerText: 'System-generated official purchase receipt. Ownership transfer subject to recorded terms & conditions.',
      isDefault: true,
    },
  });

  const defaultChallanFields = JSON.stringify({
    showPurchaseRef: true,
    showShipmentRef: true,
    showCourierTracking: true,
    showDeclaredValue: false,
    showTaxNotice: true,
    showImeiSerial: true,
    showColor: true,
    customFields: [
      { key: 'packageSealNumber', label: 'Tamper-Evident Bag / Seal No.', required: false },
      { key: 'originStateCode', label: 'Origin State / Hub Code', required: false },
    ],
  });

  const challanLegalNotice =
    'STATUTORY NOTICE: This Delivery Challan does NOT replace a GST Tax Invoice, e-Way Bill, or other required tax documentation. A static signature image on this document is a visual specimen only and is NOT a legally certified DSC unless integrated via an approved DSC/eSign provider. Format and workflow must be reviewed by your Chartered Accountant (CA).';

  await client.documentTemplate.upsert({
    where: { templateCode: 'TPL-CHALLAN-DEFAULT' },
    update: {},
    create: {
      templateCode: 'TPL-CHALLAN-DEFAULT',
      name: 'MAS Q TRADING Inter-State Inward Courier Challan',
      templateType: 'DELIVERY_CHALLAN',
      challanDocType: 'INTER_STATE_INWARD_COURIER',
      numberingFormat: 'MQT-DC-{YYYY}{MM}{DD}-{SEQ}',
      companyName: 'MAS Q TRADING',
      tagline: 'Used Mobile Procurement & Inter-State Logistics Division',
      addressLine: 'Sector 63, Noida, Gautam Buddha Nagar, Uttar Pradesh — 201301',
      contactPhone: '+91-00000-00000',
      contactEmail: 'logistics@masqtrading.local',
      authorisedSignatoryName: 'Authorised Signatory — MAS Q TRADING',
      authorisedSignatoryTitle: 'Procurement & Logistics Head (Noida)',
      signatureMode: 'VISUAL_SPECIMEN_IMAGE',
      footerText: 'Accompanying consignment transit document for verified used mobile phones consigned to MAS Q TRADING, Noida.',
      complianceNotice: challanLegalNotice,
      fieldConfigJson: defaultChallanFields,
      isDefault: true,
    },
  });

  await client.documentTemplate.upsert({
    where: { templateCode: 'TPL-CHALLAN-LOCAL' },
    update: {},
    create: {
      templateCode: 'TPL-CHALLAN-LOCAL',
      name: 'MAS Q TRADING Local Pickup / Branch Transfer Challan',
      templateType: 'DELIVERY_CHALLAN',
      challanDocType: 'BRANCH_TRANSFER',
      numberingFormat: 'MQT-BT-{YYYY}{MM}-{SEQ}',
      companyName: 'MAS Q TRADING',
      tagline: 'Intra-State Pickup & Branch Stock Movement',
      addressLine: 'Sector 63, Noida, Gautam Buddha Nagar, Uttar Pradesh — 201301',
      contactPhone: '+91-00000-00000',
      contactEmail: 'logistics@masqtrading.local',
      authorisedSignatoryName: 'Branch Operations Manager — MAS Q TRADING',
      authorisedSignatoryTitle: 'Branch Transfer Authority',
      signatureMode: 'VISUAL_SPECIMEN_IMAGE',
      footerText: 'Internal stock transfer & dealer pickup memo. Verify IMEI list upon inward check-in at Noida hub.',
      complianceNotice: challanLegalNotice,
      fieldConfigJson: JSON.stringify({
        showPurchaseRef: true,
        showShipmentRef: true,
        showCourierTracking: true,
        showDeclaredValue: true,
        showTaxNotice: true,
        showImeiSerial: true,
        showColor: true,
        customFields: [{ key: 'handoverSlipNo', label: 'Handover Verification Slip No.', required: false }],
      }),
      isDefault: false,
    },
  });

  // 4. Seed Initial Terms & Conditions v1.0
  const tcContent = [
    '1. Ownership Warranty: Seller declares they are the lawful owner of the listed mobile device(s) and that no device is stolen, lost, financed with unpaid dues, or encumbered.',
    '2. Lock & Data Clearance: Seller confirms all iCloud/Apple ID, Google FRP, and screen locks have been removed prior to handover.',
    '3. Identity Consent: Seller consents to privacy-compliant identity verification solely for statutory procurement compliance and anti-fraud audit.',
    '4. Finality: Upon acceptance and payment confirmation, title to the listed device(s) transfers irrevocably to MAS Q TRADING.',
  ].join('\n');
  const tcHash = crypto.createHash('sha256').update(tcContent).digest('hex');

  await client.termsVersion.upsert({
    where: { versionCode: 'v1.0' },
    update: {},
    create: {
      versionCode: 'v1.0',
      title: 'MAS Q TRADING Standard Used Device Purchase Agreement v1.0',
      content: tcContent,
      contentHash: tcHash,
      status: 'PUBLISHED',
      requiresSellerSignature: false,
      isActive: true,
      publishedAt: new Date(),
    },
  });

  // 5. Seed Starter Mobile Phone Brands & Models
  for (const item of STARTER_CATALOG) {
    const brand = await client.brand.upsert({
      where: { slug: item.slug },
      update: { name: item.brand, isActive: true },
      create: { name: item.brand, slug: item.slug, isActive: true },
    });

    for (const m of item.models) {
      await client.deviceModel.upsert({
        where: {
          brandId_name_storageSpec: {
            brandId: brand.id,
            name: m.name,
            storageSpec: m.storageSpec,
          },
        },
        update: {
          ramSpec: m.ramSpec,
          referencePriceA: m.priceA,
          referencePriceB: m.priceB,
          referencePriceC: m.priceC,
        },
        create: {
          brandId: brand.id,
          name: m.name,
          storageSpec: m.storageSpec,
          ramSpec: m.ramSpec,
          referencePriceA: m.priceA,
          referencePriceB: m.priceB,
          referencePriceC: m.priceC,
          isActive: true,
        },
      });
    }
  }

  // 6. Bootstrap Super Admin ONLY when explicit env password is provided (never hardcoded)
  const bootstrapPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  const bootstrapEmail = process.env.ADMIN_BOOTSTRAP_EMAIL || 'admin@masqtrading.local';
  if (bootstrapPassword && bootstrapPassword.length >= 8) {
    const existingAdmin = await client.user.findUnique({ where: { email: bootstrapEmail } });
    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(bootstrapPassword, 12);
      const adminUser = await client.user.create({
        data: {
          employeeCode: 'MQT-EMP-0001',
          fullName: 'MAS Q Super Admin',
          email: bootstrapEmail,
          phone: '+919999900001',
          passwordHash,
          branchName: 'Head Office',
          maxPurchaseLimit: '1000000.00',
          status: 'ACTIVE',
        },
      });
      const superRoleId = roleMap.get('SUPER_ADMIN');
      if (superRoleId) {
        await client.userRole.create({
          data: { userId: adminUser.id, roleId: superRoleId, assignedByUserId: adminUser.id },
        });
      }
    }
  }
}

const isDirectExecution = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectExecution) {
  runSeed()
    .then(async () => {
      console.log('MAS Q TRADING database seed completed successfully.');
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Database seed failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
