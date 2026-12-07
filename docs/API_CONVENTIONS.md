# MAS Q TRADING — API Conventions & Standards

**Document ID:** MQT-DOC-009  
**Version:** 1.0  
**Base URL:** `/api/v1`  

---

## 1. Standard API Response Envelope

Every JSON response from `/api/v1/*` conforms to a deterministic envelope defined in `packages/api-contracts`:

### Success Response (`200`, `201`)
```json
{
  "success": true,
  "message": "Purchase transaction created successfully.",
  "data": { ... },
  "meta": {
    "requestId": "req_9f21a8c4",
    "timestamp": "2026-12-06T21:00:00.000Z"
  }
}
```

### Paginated List Response (`200`)
```json
{
  "success": true,
  "data": [ ... ],
  "meta": {
    "requestId": "req_9f21a8c4",
    "timestamp": "2026-12-06T21:00:00.000Z",
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 145,
      "totalPages": 8,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  }
}
```

### Error Response (`4xx` / `5xx`)
```json
{
  "success": false,
  "error": {
    "code": "DUPLICATE_IMEI_ACTIVE",
    "message": "IMEI 356938035643809 is already linked to an active purchase record.",
    "details": [
      { "field": "imeiNumber", "issue": "Matched active record MQT-PUR-20261201-0004" }
    ]
  },
  "meta": {
    "requestId": "req_9f21a8c4",
    "timestamp": "2026-12-06T21:00:00.000Z"
  }
}
```

---

## 2. HTTP Status Code Standards

| Status | Meaning | Usage |
|---|---|---|
| `200 OK` | Standard success | GET, PATCH, PUT, action endpoints |
| `201 Created` | Resource created | POST creating users, sellers, purchases, challans |
| `400 Bad Request` | Validation error | Zod DTO validation failure or malformed Luhn IMEI |
| `401 Unauthorized` | Missing/invalid auth | Expired or absent Bearer JWT |
| `403 Forbidden` | Insufficient permissions | RBAC denial, pending account, or cross-employee record access |
| `404 Not Found` | Resource missing | Non-existent or soft-deleted entity ID |
| `409 Conflict` | Business/uniqueness conflict | Duplicate phone/email, active IMEI conflict, locked completed purchase |
| `422 Unprocessable Entity` | Business rule failure | Missing T&C acceptance, missing signature, insufficient photos |
| `429 Too Many Requests` | Rate limit exceeded | Auth brute-force protection |
| `500 Internal Error` | Unexpected server fault | Sanitized error; full details logged server-side only |

---

## 3. Pagination, Sorting & Filtering Conventions

- **Pagination Query Params:** `?page=1&limit=20` (default `page=1`, `limit=20`, max `limit=100`).
- **Sorting:** `?sortBy=createdAt&sortOrder=desc` (validated against an explicit per-endpoint allowlist of columns).
- **Filtering:** Explicit typed params, e.g.:
  - `?search=356938` (IMEI, transaction ref, seller phone/name)
  - `?status=COMPLETED`
  - `?fromDate=2026-12-01T00:00:00Z&toDate=2026-12-31T23:59:59Z`
  - `?sellerId=...&brandId=...&employeeId=...`

---

## 4. Security & Header Conventions

- `Authorization: Bearer <token>` on all protected routes.
- `X-Request-Id` echoed in every response header & `meta.requestId` for traceability.
- **No PII in Query Strings where avoidable:** ID numbers / sensitive tokens sent in POST/PATCH JSON bodies, never logged in access logs.
- **Swagger / OpenAPI:** Automatically served at `/api/docs` and raw spec at `/api/openapi.json`.
