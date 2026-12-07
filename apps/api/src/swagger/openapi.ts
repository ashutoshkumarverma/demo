export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'MAS Q TRADING — Used Mobile Purchase Management API',
    version: '1.0.0',
    description:
      'Centralized REST API powering the MAS Q TRADING Employee Mobile App and Admin Web Dashboard.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  tags: [
    { name: 'System', description: 'Health, readiness, and architecture diagnostics' },
    { name: 'Auth', description: 'Authentication, token rotation, logout, OTP, and bootstrap setup' },
    { name: 'Users', description: 'Staff accounts, approval, activation, suspension, and role assignment' },
    { name: 'Roles', description: 'RBAC roles and granular permissions' },
    { name: 'Sellers', description: 'Seller registration, duplicate checks, edit audit, and KYC workflow' },
    { name: 'Catalog', description: 'Mobile brands and models catalog' },
    { name: 'IMEI', description: 'IMEI Luhn validation and business duplicate detection' },
    { name: 'Operations', description: 'Parties, Devices, Purchases, Documents, Reports, Settings, Audit Logs, Notifications' },
  ],
  paths: {
    '/system/status': {
      get: {
        tags: ['System'],
        summary: 'Retrieve central database and architecture status',
        responses: { '200': { description: 'Live database entity counts and environment metadata' } },
      },
    },
    '/auth/bootstrap-status': {
      get: {
        tags: ['Auth'],
        summary: 'Check whether initial Super Admin setup is required and OTP provider status',
        responses: { '200': { description: 'Bootstrap and provider flags' } },
      },
    },
    '/auth/bootstrap-admin': {
      post: {
        tags: ['Auth'],
        summary: 'One-time initial Super Admin creation when no active Super Admin exists',
        responses: { '201': { description: 'Super Admin created and authenticated' }, '409': { description: 'Bootstrap locked' } },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Employee self-registration (created in PENDING_APPROVAL until Admin activates)',
        responses: { '201': { description: 'Account pending approval' }, '409': { description: 'Duplicate email or mobile' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate via email or mobile number and password',
        responses: { '200': { description: 'Access & rotated refresh token bundle' }, '401': { description: 'Invalid credentials' }, '429': { description: 'Account temporarily locked after failed attempts' } },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh token and issue fresh JWT access token (with reuse detection)',
        responses: { '200': { description: 'Rotated tokens' }, '401': { description: 'Invalid or compromised refresh token' } },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        security: [{ bearerAuth: [] }],
        summary: 'Invalidate current or all sessions and increment tokenVersion',
        responses: { '200': { description: 'Session terminated' } },
      },
    },
    '/auth/otp/request': {
      post: {
        tags: ['Auth'],
        summary: 'Request OTP via configured SMS/Email gateway (501 if unconfigured)',
        responses: { '200': { description: 'OTP dispatched' }, '501': { description: 'OTP provider not configured' } },
      },
    },
    '/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Queue time-limited password reset token',
        responses: { '200': { description: 'Request accepted' } },
      },
    },
    '/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Complete password reset using token',
        responses: { '200': { description: 'Password updated' }, '400': { description: 'Invalid or expired token' } },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        security: [{ bearerAuth: [] }],
        summary: 'Fetch authenticated principal profile and RBAC permissions',
        responses: { '200': { description: 'Authenticated user profile' } },
      },
    },
    '/users': {
      get: {
        tags: ['Users'],
        security: [{ bearerAuth: [] }],
        summary: 'List staff accounts with pagination, filtering, and search',
        responses: { '200': { description: 'Paginated staff directory' }, '403': { description: 'Forbidden' } },
      },
      post: {
        tags: ['Users'],
        security: [{ bearerAuth: [] }],
        summary: 'Create active staff account with assigned roles',
        responses: { '201': { description: 'Staff created' }, '403': { description: 'Forbidden' } },
      },
    },
    '/users/{id}': {
      patch: {
        tags: ['Users'],
        security: [{ bearerAuth: [] }],
        summary: 'Update staff profile fields (fullName, branchName, maxPurchaseLimit)',
        responses: { '200': { description: 'Staff profile updated' } },
      },
    },
    '/users/{id}/status': {
      patch: {
        tags: ['Users'],
        security: [{ bearerAuth: [] }],
        summary: 'Activate, suspend, or deactivate a staff account and revoke sessions',
        responses: { '200': { description: 'Status updated' } },
      },
    },
    '/users/{id}/roles': {
      patch: {
        tags: ['Users'],
        security: [{ bearerAuth: [] }],
        summary: 'Assign RBAC roles to a staff account',
        responses: { '200': { description: 'Roles updated' } },
      },
    },
    '/roles': {
      get: {
        tags: ['Roles'],
        security: [{ bearerAuth: [] }],
        summary: 'List RBAC roles and their bound permissions',
        responses: { '200': { description: 'Roles list' } },
      },
    },
    '/roles/{id}/permissions': {
      patch: {
        tags: ['Roles'],
        security: [{ bearerAuth: [] }],
        summary: 'Update granular permissions assigned to a role (locks SUPER_ADMIN, revokes user sessions)',
        responses: { '200': { description: 'Role permissions updated' }, '403': { description: 'Forbidden' } },
      },
    },
    '/permissions': {
      get: {
        tags: ['Roles'],
        security: [{ bearerAuth: [] }],
        summary: 'List all granular backend permissions',
        responses: { '200': { description: 'Permissions list' } },
      },
    },
    '/sellers': {
      get: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Search and filter registered sellers (sensitive fields masked per RBAC)',
        responses: { '200': { description: 'Paginated seller directory' } },
      },
      post: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Register new seller with category, address, and duplicate safeguards',
        responses: { '201': { description: 'Seller registered' }, '409': { description: 'Duplicate seller detected' } },
      },
    },
    '/sellers/verifications': {
      get: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Paginated seller KYC verification queue with status, provider, and date filters',
        responses: { '200': { description: 'Paginated verification queue' } },
      },
    },
    '/sellers/check-duplicate': {
      get: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Check for existing seller by mobile number or name + PIN code',
        responses: { '200': { description: 'Duplicate match analysis' } },
      },
    },
    '/sellers/kyc-providers/status': {
      get: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Inspect configured KYC adapters and sandbox warning notice',
        responses: { '200': { description: 'Provider adapter availability' } },
      },
    },
    '/sellers/{id}': {
      get: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Get seller profile, addresses, consents, and verification history',
        responses: { '200': { description: 'Seller details' } },
      },
      patch: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Update seller profile/address with mandatory before/after audit log',
        responses: { '200': { description: 'Seller updated' } },
      },
    },
    '/sellers/{id}/purchases': {
      get: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'List purchase transaction history for this seller',
        responses: { '200': { description: 'Purchase history' } },
      },
    },
    '/sellers/{id}/verifications/consent': {
      post: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Record explicit seller verification consent before initiating KYC',
        responses: { '201': { description: 'Consent recorded' } },
      },
    },
    '/sellers/{id}/verifications/initiate': {
      post: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Initiate KYC verification via Sandbox, Official Alt ID, or Approved Partner adapter',
        responses: { '201': { description: 'Verification initiated' }, '400': { description: 'Plaintext Aadhaar blocked or missing consent' } },
      },
    },
    '/sellers/{id}/verifications/{verifId}/complete': {
      post: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Complete provider verification callback or perform Admin manual KYC review',
        responses: { '200': { description: 'Verification updated' }, '403': { description: 'Requires kyc:verify for manual review' } },
      },
    },
    '/sellers/retention/enforce': {
      post: {
        tags: ['Sellers'],
        security: [{ bearerAuth: [] }],
        summary: 'Purge expired KYC payload references per configured retention policy',
        responses: { '200': { description: 'Retention policy enforcement summary' } },
      },
    },
    '/catalog/brands': {
      get: {
        tags: ['Catalog'],
        summary: 'List active mobile phone brands and models',
        responses: { '200': { description: 'List of active brands with models' } },
      },
    },
    '/imei/validate': {
      post: {
        tags: ['IMEI'],
        summary: 'Validate 15-digit IMEI Luhn check digit and check company database records',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['imeiNumber'],
                properties: { imeiNumber: { type: 'string', example: '356938035643809' } },
              },
            },
          },
        },
        responses: { '200': { description: 'Luhn and business duplicate status result' }, '400': { description: 'Invalid request payload' } },
      },
    },
    '/parties': {
      get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List parties with search, filtering, and pagination', responses: { '200': { description: 'OK' } } },
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Register a party record', responses: { '201': { description: 'Created' } } },
    },
    '/devices': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List devices with search, brand/condition filters, date range, and pagination', responses: { '200': { description: 'OK' } } } },
    '/devices/imeis': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List and search IMEI records across devices', responses: { '200': { description: 'OK' } } } },
    '/devices/{id}': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Inspect device specs, IMEIs, photos, functional checks, purchase, and challans', responses: { '200': { description: 'OK' } } } },
    '/purchases': {
      get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List purchases (scoped by role)', responses: { '200': { description: 'OK' } } },
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Create multi-device purchase transaction (atomic DB tx, idempotent)', responses: { '201': { description: 'Purchase created' } } },
    },
    '/purchases/dashboard': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Employee dashboard live summary scoped to user permissions', responses: { '200': { description: 'OK' } } } },
    '/purchases/active-terms': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Fetch active Terms & Conditions version', responses: { '200': { description: 'OK' } } } },
    '/purchases/{id}': {
      get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Fetch full purchase details, devices, photos, IMEIs, receipts, challans, and timeline', responses: { '200': { description: 'OK' } } },
      patch: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Update draft or non-completed purchase (completed purchases immutable)', responses: { '200': { description: 'Updated' }, '409': { description: 'Immutable purchase' } } },
    },
    '/purchases/{id}/status': {
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Submit, confirm, approve, reject, cancel, or reopen purchase status', responses: { '200': { description: 'Status changed' } } },
    },
    '/purchases/{id}/correct': {
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Controlled void-and-reissue correction for completed purchases', responses: { '201': { description: 'Replacement draft created' } } },
    },
    '/purchases/{id}/agreement/accept': {
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Capture explicit seller agreement review, handwritten signature PNG, and employee confirmation', responses: { '200': { description: 'Acceptance recorded' }, '400': { description: 'Personal seller acceptance or signature required' } } },
    },
    '/purchases/{id}/receipts': {
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Issue immutable PDF purchase receipt for a completed purchase (or return existing active receipt)', responses: { '201': { description: 'Receipt PDF generated' } } },
    },
    '/terms': {
      get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List all historical and draft Terms & Conditions versions', responses: { '200': { description: 'OK' } } },
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Create a new Terms & Conditions draft or published version', responses: { '201': { description: 'Created' } } },
    },
    '/terms/active': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Fetch currently active published Terms & Conditions', responses: { '200': { description: 'OK' } } } },
    '/terms/acceptances': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Search and inspect seller agreement acceptance audit records', responses: { '200': { description: 'OK' } } } },
    '/terms/{id}': { patch: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Edit an unpublished DRAFT Terms & Conditions version (published/accepted versions locked with 409)', responses: { '200': { description: 'Updated' }, '409': { description: 'Locked' } } } },
    '/terms/{id}/publish': { post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Publish a draft Terms & Conditions version', responses: { '200': { description: 'Published' } } } },
    '/terms/{id}/activate': { post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Activate a published Terms & Conditions version', responses: { '200': { description: 'Activated' } } } },
    '/terms/{id}/deactivate': { post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Deactivate a Terms & Conditions version without altering content', responses: { '200': { description: 'Deactivated' } } } },
    '/receipts': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Search purchase receipts history by receipt #, verification code, transaction #, seller, or IMEI', responses: { '200': { description: 'OK' } } } },
    '/receipts/verify': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Verify receipt authenticity and PDF SHA-256 vault integrity by verification code or receipt #', responses: { '200': { description: 'Verification snapshot' } } } },
    '/receipts/{id}/reprint': { post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Log an audited receipt reprint without altering the original PDF', responses: { '200': { description: 'Reprint logged' } } } },
    '/challans': {
      get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List and search Delivery Challans history by number, verification ref, courier, tracking #, party, or IMEI', responses: { '200': { description: 'OK' } } },
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Generate a Delivery Challan PDF from selected purchase/inventory devices with preloaded letterhead and signatory config', responses: { '201': { description: 'Delivery Challan generated' } } },
    },
    '/challans/verify': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Verify Delivery Challan authenticity and PDF SHA-256 checksum', responses: { '200': { description: 'Verification snapshot' } } } },
    '/challans/{id}': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Fetch full Delivery Challan details and manifest items', responses: { '200': { description: 'OK' } } } },
    '/challans/{id}/status': { post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Dispatch, mark received, or cancel a Delivery Challan', responses: { '200': { description: 'Status updated' } } } },
    '/challans/{id}/reprint': { post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Log an audited Delivery Challan reprint without altering the original PDF', responses: { '200': { description: 'Reprint logged' } } } },
    '/documents': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List stored document metadata', responses: { '200': { description: 'OK' } } } },
    '/documents/templates': {
      get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List company letterhead and Delivery Challan templates', responses: { '200': { description: 'OK' } } },
      post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Create a configurable Delivery Challan or Purchase Receipt template', responses: { '201': { description: 'Template created' } } },
    },
    '/documents/templates/{id}': { patch: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Update company letterhead, logo, PDF/image letterhead, signatory, numbering format, and configurable fields', responses: { '200': { description: 'Updated' } } } },
    '/documents/upload': { post: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Upload validated photograph or PDF to private vault', responses: { '201': { description: 'Uploaded' } } } },
    '/documents/files/{id}/content': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Stream protected document content with RBAC/ownership check', responses: { '200': { description: 'Binary file content' } } } },
    '/reports/summary': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Live dashboard KPI summary scoped by role permissions', responses: { '200': { description: 'OK' } } } },
    '/reports/filters': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Retrieve active filter dropdown options (sellers, parties, brands, models, employees, statuses)', responses: { '200': { description: 'OK' } } } },
    '/reports/analytics': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Filtered analytics breakdown by status, payment method, brand, and daily trend', responses: { '200': { description: 'OK' } } } },
    '/reports/daily': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Daily purchase report with per-day KPIs and employee-wise breakdown', responses: { '200': { description: 'OK' } } } },
    '/reports/parties': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Party-wise procurement report with RBAC contact masking and date range history', responses: { '200': { description: 'OK' } } } },
    '/reports/brands': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Brand & model report with device count, total spend, and average purchase price', responses: { '200': { description: 'OK' } } } },
    '/reports/employees': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Employee-wise procurement summary with pending vs completed transactions', responses: { '200': { description: 'OK' } } } },
    '/reports/imeis': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Authorised IMEI/Serial/Model/Purchase ID search report', responses: { '200': { description: 'OK' } } } },
    '/reports/export': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Authorized CSV, Excel (.xlsx), or PDF export respecting active filters and RBAC scope', responses: { '200': { description: 'CSV, XLSX, or PDF download' }, '403': { description: 'Forbidden' } } } },
    '/settings': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List company configuration settings', responses: { '200': { description: 'OK' } } } },
    '/audit-logs': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Inspect immutable audit log stream', responses: { '200': { description: 'OK' } } } },
    '/notifications': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'List notifications for current user', responses: { '200': { description: 'OK' } } } },
    '/notifications/unread-count': { get: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Get unread notification count for current user', responses: { '200': { description: 'OK' } } } },
    '/notifications/read-all': { patch: { tags: ['Operations'], security: [{ bearerAuth: [] }], summary: 'Mark all unread notifications for current user as read', responses: { '200': { description: 'OK' } } } },
  },
};
