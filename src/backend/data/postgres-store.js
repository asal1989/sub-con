'use strict';

const crypto = require('node:crypto');
const { getDatabaseConfig } = require('../config/env');
const { encryptField, decryptField } = require('../common/crypto');

function requirePg() {
  try {
    return require('pg');
  } catch (error) {
    throw new Error('PostgreSQL driver is missing. Run: npm install pg');
  }
}

function createPostgresStore(config = getDatabaseConfig()) {
  const { Pool } = requirePg();
  const pool = new Pool(config);

  return {
    async close() {
      await pool.end();
    },
    async all(name) {
      const adapter = adapters[name];
      if (!adapter) {
        return [];
      }
      return adapter.all(pool);
    },
    async find(name, id) {
      const adapter = adapters[name];
      if (!adapter) {
        return null;
      }
      return adapter.find(pool, id);
    },
    async findByEmail(name, email) {
      const adapter = adapters[name];
      if (!adapter || !adapter.findByEmail) {
        return null;
      }
      return adapter.findByEmail(pool, email);
    },
    async insert(name, record) {
      const adapter = adapters[name];
      if (!adapter) {
        return record;
      }
      return adapter.insert(pool, record);
    },
    async update(name, id, patch) {
      const adapter = adapters[name];
      if (!adapter) {
        return null;
      }
      return adapter.update(pool, id, patch);
    },
    async where(name, predicate) {
      const records = await this.all(name);
      return records.filter(predicate);
    },
    async count(name) {
      const adapter = adapters[name];
      if (!adapter) {
        return 0;
      }
      return adapter.count(pool);
    },
    async snapshot() {
      const snapshot = {};
      for (const name of Object.keys(adapters)) {
        snapshot[name] = await this.all(name);
      }
      return snapshot;
    },
  };
}

function rowToSubcontractor(row) {
  return {
    id: row.id,
    subcontractorCode: row.subcontractor_code,
    companyName: row.company_name,
    contactPerson: row.contact_person,
    mobileNumber: row.mobile_number,
    email: row.email,
    gstNumber: row.gst_number,
    panNumber: row.pan_number,
    address: {
      addressLine1: row.address_line1,
      addressLine2: row.address_line2,
      city: row.city,
      state: row.state,
      postalCode: row.postal_code,
    },
    bankDetails: {
      accountName: row.bank_account_name,
      accountNumberEncrypted: row.bank_account_number_encrypted,
      accountNumber: decryptField(row.bank_account_number_encrypted),
      ifsc: row.bank_ifsc,
      bankName: row.bank_name,
    },
    tradeCategory: row.trade_category,
    contractStartDate: dateOnly(row.contract_start_date),
    contractEndDate: dateOnly(row.contract_end_date),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToUser(row) {
  return {
    id: row.id,
    roleId: row.role_id,
    roleCode: row.role_code,
    roleName: row.role_name,
    fullName: row.full_name,
    email: row.email,
    mobileNumber: row.mobile_number,
    passwordHash: row.password_hash,
    mfaEnabled: row.mfa_enabled,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToRole(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
  };
}

function rowToRolePermission(row) {
  return {
    id: row.id,
    roleCode: row.role_code,
    permissions: row.permissions || [],
    updatedAt: row.updated_at,
  };
}

function rowToAuditLog(row) {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    beforeData: row.before_data,
    afterData: row.after_data,
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    createdAt: row.created_at,
  };
}

function rowToNotificationRead(row) {
  return {
    id: row.id,
    notificationId: row.notification_id,
    userId: row.user_id,
    readAt: row.read_at,
  };
}

function rowToProject(row) {
  return {
    id: row.id,
    projectCode: row.project_code,
    name: row.name,
    clientName: row.client_name,
    startDate: dateOnly(row.start_date),
    endDate: dateOnly(row.end_date),
    budgetAmount: Number(row.budget_amount),
    status: row.status,
    siteLocations: [],
    workPackages: [],
    assignedSubcontractors: [],
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

function rowToWorkOrder(row, boqItems = [], revisions = []) {
  return {
    id: row.id,
    workOrderCode: row.work_order_code,
    subcontractorId: row.subcontractor_id,
    projectId: row.project_id,
    workPackageId: row.work_package_id,
    scopeOfWork: row.scope_of_work,
    originalValue: Number(row.original_value),
    revisedValue: Number(row.revised_value),
    retentionPercent: Number(row.retention_percent),
    gstPercent: Number(row.gst_percent),
    tdsPercent: Number(row.tds_percent),
    mobilizationAdvance: Number(row.mobilization_advance),
    startDate: dateOnly(row.start_date),
    endDate: dateOnly(row.end_date),
    status: row.status,
    boqItems,
    revisions,
    agreementDocuments: [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToBoqItem(row) {
  return {
    id: row.id,
    itemCode: row.item_code,
    description: row.description,
    unit: row.unit,
    quantity: Number(row.quantity),
    rate: Number(row.rate),
    gstPercent: row.gst_percent === null ? null : Number(row.gst_percent),
    sequenceNo: row.sequence_no,
  };
}

function rowToMeasurementBook(row, items = []) {
  return {
    id: row.id,
    mbNumber: row.mb_number,
    projectId: row.project_id,
    workOrderId: row.work_order_id,
    subcontractorId: row.subcontractor_id,
    siteLocationId: row.site_location_id,
    measurementDate: dateOnly(row.measurement_date),
    periodStart: dateOnly(row.period_start),
    periodEnd: dateOnly(row.period_end),
    submittedBy: row.submitted_by,
    verifiedBy: row.verified_by,
    status: row.status,
    remarks: row.remarks,
    items,
    submittedAt: row.submitted_at,
    verifiedAt: row.verified_at,
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

function rowToMeasurementBookItem(row) {
  return {
    id: row.id,
    boqItemId: row.boq_item_id,
    itemCode: row.item_code,
    description: row.description,
    completedQuantity: Number(row.completed_quantity),
    unit: row.unit,
    progressPercent: Number(row.progress_percent),
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    photoIds: [],
    engineerVerified: row.engineer_verified,
    remarks: row.remarks,
  };
}

function rowToBill(row, items = [], measurementBookIds = [], accountingEntries = []) {
  return {
    id: row.id,
    billNumber: row.bill_number,
    billType: row.bill_type,
    projectId: row.project_id,
    workOrderId: row.work_order_id,
    subcontractorId: row.subcontractor_id,
    billingPeriodStart: dateOnly(row.billing_period_start),
    billingPeriodEnd: dateOnly(row.billing_period_end),
    status: row.status,
    measurementBookIds,
    items,
    summary: {
      grossAmount: Number(row.gross_amount),
      gstAmount: Number(row.gst_amount),
      retentionPercent: row.gross_amount ? Number(row.retention_amount) / Number(row.gross_amount) * 100 : 0,
      retentionAmount: Number(row.retention_amount),
      mobilizationAdvanceRecovery: Number(row.mobilization_advance_recovery),
      materialRecovery: Number(row.material_recovery),
      penaltyDeduction: Number(row.penalty_deduction),
      otherAdjustments: Number(row.other_adjustments),
      tdsPercent: row.gross_amount ? Number(row.tds_amount) / Number(row.gross_amount) * 100 : 0,
      tdsAmount: Number(row.tds_amount),
      totalDeductions: Number(row.retention_amount) + Number(row.mobilization_advance_recovery) + Number(row.material_recovery) + Number(row.penalty_deduction) + Number(row.tds_amount) - Number(row.other_adjustments),
      netPayable: Number(row.net_payable),
    },
    accountingEntries,
    createdBy: row.created_by,
    submittedAt: row.submitted_at,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

function rowToBillItem(row) {
  return {
    id: row.id,
    boqItemId: row.boq_item_id,
    itemCode: row.item_code,
    description: row.description,
    unit: row.unit,
    workOrderQuantity: Number(row.work_order_quantity),
    previousBilledQuantity: Number(row.previous_billed_quantity),
    currentBilledQuantity: Number(row.current_billed_quantity),
    cumulativeBilledQuantity: Number(row.cumulative_billed_quantity),
    balanceQuantity: Number(row.balance_quantity),
    rate: Number(row.rate),
    taxableAmount: Number(row.taxable_amount),
    gstPercent: Number(row.gst_percent),
    gstAmount: Number(row.gst_amount),
    totalAmount: Number(row.total_amount),
  };
}

function rowToApproval(row) {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    approverId: row.approver_id,
    roleCode: row.role_code,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    comments: row.comments,
    rejectionReason: row.rejection_reason,
    actedAt: row.acted_at,
  };
}

function rowToPayment(row) {
  return {
    id: row.id,
    voucherNumber: row.voucher_number,
    billId: row.bill_id,
    subcontractorId: row.subcontractor_id,
    paymentMode: row.payment_mode,
    paymentDate: dateOnly(row.payment_date),
    paidAmount: Number(row.paid_amount),
    bankReference: row.bank_reference,
    chequeNumber: row.cheque_number,
    status: row.status,
    createdBy: row.created_by,
    approvedBy: row.approved_by,
    createdAt: row.created_at,
  };
}

function rowToDocument(row) {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    documentType: row.document_type,
    fileName: row.file_name,
    storageKey: row.storage_key,
    versionNumber: row.version_number,
    expiryDate: dateOnly(row.expiry_date),
    uploadedBy: row.uploaded_by,
    uploadedAt: row.uploaded_at,
    isCurrent: row.is_current,
  };
}

const adapters = {
  roles: {
    async all(pool) {
      const result = await pool.query('SELECT * FROM roles ORDER BY code');
      return result.rows.map(rowToRole);
    },
    async find(pool, id) {
      const result = await pool.query('SELECT * FROM roles WHERE id = $1', [id]);
      return result.rows[0] ? rowToRole(result.rows[0]) : null;
    },
    async count(pool) {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM roles');
      return result.rows[0].count;
    },
    async insert(pool, record) {
      const result = await pool.query('INSERT INTO roles (id, code, name) VALUES ($1,$2,$3) RETURNING *', [record.id, record.code, record.name]);
      return rowToRole(result.rows[0]);
    },
    async update(pool, id, patch) {
      const existing = await this.find(pool, id);
      if (!existing) {
        return null;
      }
      const result = await pool.query('UPDATE roles SET code = $2, name = $3 WHERE id = $1 RETURNING *', [id, patch.code || existing.code, patch.name || existing.name]);
      return rowToRole(result.rows[0]);
    },
  },
  rolePermissions: {
    async all(pool) {
      const result = await pool.query('SELECT * FROM role_permissions ORDER BY role_code');
      return result.rows.map(rowToRolePermission);
    },
    async find(pool, id) {
      const result = await pool.query('SELECT * FROM role_permissions WHERE id = $1 OR role_code = $1', [id]);
      return result.rows[0] ? rowToRolePermission(result.rows[0]) : null;
    },
    async count(pool) {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM role_permissions');
      return result.rows[0].count;
    },
    async insert(pool, record) {
      const result = await pool.query(`
        INSERT INTO role_permissions (id, role_code, permissions, updated_at)
        VALUES ($1,$2,$3,now())
        ON CONFLICT (role_code) DO UPDATE SET permissions = EXCLUDED.permissions, updated_at = now()
        RETURNING *
      `, [record.id, record.roleCode, JSON.stringify(record.permissions || [])]);
      return rowToRolePermission(result.rows[0]);
    },
    async update(pool, id, patch) {
      const result = await pool.query(`
        UPDATE role_permissions
        SET permissions = $2, updated_at = now()
        WHERE id = $1 OR role_code = $1
        RETURNING *
      `, [id, JSON.stringify(patch.permissions || [])]);
      return result.rows[0] ? rowToRolePermission(result.rows[0]) : null;
    },
  },
  notificationReads: {
    async all(pool) {
      const result = await pool.query('SELECT * FROM notification_reads ORDER BY read_at DESC');
      return result.rows.map(rowToNotificationRead);
    },
    async find(pool, id) {
      const result = await pool.query('SELECT * FROM notification_reads WHERE id = $1', [id]);
      return result.rows[0] ? rowToNotificationRead(result.rows[0]) : null;
    },
    async count(pool) {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM notification_reads');
      return result.rows[0].count;
    },
    async insert(pool, record) {
      const result = await pool.query(`
        INSERT INTO notification_reads (id, notification_id, user_id, read_at)
        VALUES ($1,$2,$3,$4)
        ON CONFLICT (notification_id, user_id) DO UPDATE
        SET read_at = EXCLUDED.read_at
        RETURNING *
      `, [record.id, record.notificationId, record.userId, record.readAt]);
      return rowToNotificationRead(result.rows[0]);
    },
    async update(pool, id, patch) {
      const fields = [];
      const values = [id];
      if (patch.readAt !== undefined) {
        fields.push(`read_at = $${values.push(patch.readAt)}`);
      }
      if (fields.length === 0) {
        return this.find(pool, id);
      }
      const result = await pool.query(
        `UPDATE notification_reads SET ${fields.join(', ')} WHERE id = $1 RETURNING *`,
        values,
      );
      return result.rows[0] ? rowToNotificationRead(result.rows[0]) : null;
    },
  },
  auditLogs: {
    async all(pool) {
      const result = await pool.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 500');
      return result.rows.map(rowToAuditLog);
    },
    async find(pool, id) {
      const result = await pool.query('SELECT * FROM audit_logs WHERE id = $1', [id]);
      return result.rows[0] ? rowToAuditLog(result.rows[0]) : null;
    },
    async count(pool) {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM audit_logs');
      return result.rows[0].count;
    },
    async insert(pool, record) {
      const result = await pool.query(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, before_data, after_data, ip_address, user_agent, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        RETURNING *
      `, [
        record.id,
        record.actorUserId,
        record.action,
        record.entityType,
        record.entityId,
        record.beforeData,
        record.afterData,
        record.ipAddress,
        record.userAgent,
        record.createdAt,
      ]);
      return rowToAuditLog(result.rows[0]);
    },
    async update() {
      return null;
    },
  },
  users: {
    async all(pool) {
      const result = await pool.query(`
        SELECT users.*, roles.code AS role_code, roles.name AS role_name
        FROM users
        JOIN roles ON roles.id = users.role_id
        ORDER BY users.created_at DESC
      `);
      return result.rows.map(rowToUser);
    },
    async find(pool, id) {
      const result = await pool.query(`
        SELECT users.*, roles.code AS role_code, roles.name AS role_name
        FROM users
        JOIN roles ON roles.id = users.role_id
        WHERE users.id = $1
      `, [id]);
      return result.rows[0] ? rowToUser(result.rows[0]) : null;
    },
    async findByEmail(pool, email) {
      const result = await pool.query(`
        SELECT users.*, roles.code AS role_code, roles.name AS role_name
        FROM users
        JOIN roles ON roles.id = users.role_id
        WHERE lower(users.email) = lower($1)
      `, [email]);
      return result.rows[0] ? rowToUser(result.rows[0]) : null;
    },
    async count(pool) {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM users');
      return result.rows[0].count;
    },
    async insert(pool, record) {
      const result = await pool.query(`
        INSERT INTO users (id, role_id, full_name, email, mobile_number, password_hash, mfa_enabled, is_active, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9, now()),COALESCE($10, now()))
        RETURNING *
      `, [
        record.id,
        record.roleId,
        record.fullName,
        record.email,
        record.mobileNumber,
        record.passwordHash,
        Boolean(record.mfaEnabled),
        record.isActive !== false,
        record.createdAt,
        record.updatedAt,
      ]);
      const roleResult = await pool.query('SELECT code AS role_code, name AS role_name FROM roles WHERE id = $1', [result.rows[0].role_id]);
      return rowToUser({ ...result.rows[0], ...roleResult.rows[0] });
    },
    async update(pool, id, patch) {
      const existing = await this.find(pool, id);
      if (!existing) {
        return null;
      }
      const result = await pool.query(`
        UPDATE users
        SET role_id = COALESCE($2, role_id),
            full_name = COALESCE($3, full_name),
            mobile_number = COALESCE($4, mobile_number),
            password_hash = COALESCE($5, password_hash),
            mfa_enabled = COALESCE($6, mfa_enabled),
            is_active = COALESCE($7, is_active),
            updated_at = now()
        WHERE id = $1
        RETURNING *
      `, [
        id,
        patch.roleId || null,
        patch.fullName ?? null,
        patch.mobileNumber ?? null,
        patch.passwordHash || null,
        patch.mfaEnabled === undefined ? null : Boolean(patch.mfaEnabled),
        patch.isActive === undefined ? null : Boolean(patch.isActive),
      ]);
      const roleResult = await pool.query('SELECT code AS role_code, name AS role_name FROM roles WHERE id = $1', [result.rows[0].role_id]);
      return rowToUser({ ...result.rows[0], ...roleResult.rows[0] });
    },
  },
  subcontractors: {
    async all(pool) {
      const result = await pool.query('SELECT * FROM subcontractors ORDER BY created_at DESC');
      return result.rows.map(rowToSubcontractor);
    },
    async find(pool, id) {
      const result = await pool.query('SELECT * FROM subcontractors WHERE id = $1', [id]);
      return result.rows[0] ? rowToSubcontractor(result.rows[0]) : null;
    },
    async count(pool) {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM subcontractors');
      return result.rows[0].count;
    },
    async insert(pool, record) {
      const address = record.address || {};
      const bank = record.bankDetails || {};
      const result = await pool.query(`
        INSERT INTO subcontractors (
          id, subcontractor_code, company_name, contact_person, mobile_number, email, gst_number, pan_number,
          address_line1, address_line2, city, state, postal_code, bank_account_name, bank_account_number_encrypted,
          bank_ifsc, bank_name, trade_category, contract_start_date, contract_end_date, status
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
        RETURNING *
      `, [
        record.id,
        record.subcontractorCode,
        record.companyName,
        record.contactPerson,
        record.mobileNumber,
        record.email,
        record.gstNumber,
        record.panNumber,
        address.addressLine1 || address.line1 || null,
        address.addressLine2 || address.line2 || null,
        address.city || null,
        address.state || null,
        address.postalCode || null,
        bank.accountName || null,
        encryptField(bank.accountNumberEncrypted || bank.accountNumber || null),
        bank.ifsc || null,
        bank.bankName || null,
        record.tradeCategory,
        record.contractStartDate,
        record.contractEndDate,
        record.status,
      ]);
      return rowToSubcontractor(result.rows[0]);
    },
    async update(pool, id, patch) {
      const current = await this.find(pool, id);
      if (!current) {
        return null;
      }
      const next = { ...current, ...patch };
      const address = next.address || {};
      const bank = next.bankDetails || {};
      const result = await pool.query(`
        UPDATE subcontractors
        SET company_name = $2, contact_person = $3, mobile_number = $4, email = $5, gst_number = $6, pan_number = $7,
            address_line1 = $8, address_line2 = $9, city = $10, state = $11, postal_code = $12,
            bank_account_name = $13, bank_account_number_encrypted = $14, bank_ifsc = $15, bank_name = $16,
            trade_category = $17, contract_start_date = $18, contract_end_date = $19, status = $20, updated_at = now()
        WHERE id = $1
        RETURNING *
      `, [
        id,
        next.companyName,
        next.contactPerson,
        next.mobileNumber,
        next.email,
        next.gstNumber,
        next.panNumber,
        address.addressLine1 || null,
        address.addressLine2 || null,
        address.city || null,
        address.state || null,
        address.postalCode || null,
        bank.accountName || null,
        encryptField(bank.accountNumberEncrypted || bank.accountNumber || null),
        bank.ifsc || null,
        bank.bankName || null,
        next.tradeCategory,
        next.contractStartDate,
        next.contractEndDate,
        next.status,
      ]);
      return rowToSubcontractor(result.rows[0]);
    },
  },
  projects: {
    async all(pool) {
      const result = await pool.query('SELECT * FROM projects ORDER BY created_at DESC');
      return result.rows.map(rowToProject);
    },
    async find(pool, id) {
      const result = await pool.query('SELECT * FROM projects WHERE id = $1', [id]);
      return result.rows[0] ? rowToProject(result.rows[0]) : null;
    },
    async count(pool) {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM projects');
      return result.rows[0].count;
    },
    async insert(pool, record) {
      const result = await pool.query(`
        INSERT INTO projects (id, project_code, name, client_name, start_date, end_date, budget_amount, status)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        RETURNING *
      `, [record.id, record.projectCode, record.name, record.clientName, record.startDate, record.endDate, record.budgetAmount, record.status]);
      return rowToProject(result.rows[0]);
    },
    async update(pool, id, patch) {
      const current = await this.find(pool, id);
      if (!current) {
        return null;
      }
      const next = { ...current, ...patch };
      const result = await pool.query(`
        UPDATE projects
        SET project_code = $2,
            name = $3,
            client_name = $4,
            start_date = $5,
            end_date = $6,
            budget_amount = $7,
            status = $8
        WHERE id = $1
        RETURNING *
      `, [
        id,
        next.projectCode,
        next.name,
        next.clientName,
        next.startDate,
        next.endDate,
        next.budgetAmount,
        next.status,
      ]);
      return result.rows[0] ? rowToProject(result.rows[0]) : null;
    },
  },
};

adapters.workOrders = {
  async all(pool) {
    const result = await pool.query('SELECT * FROM work_orders ORDER BY created_at DESC');
    return Promise.all(result.rows.map((row) => hydrateWorkOrder(pool, row)));
  },
  async find(pool, id) {
    const result = await pool.query('SELECT * FROM work_orders WHERE id = $1', [id]);
    return result.rows[0] ? hydrateWorkOrder(pool, result.rows[0]) : null;
  },
  async count(pool) {
    const result = await pool.query('SELECT COUNT(*)::int AS count FROM work_orders');
    return result.rows[0].count;
  },
  async insert(pool, record) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`
        INSERT INTO work_orders (
          id, work_order_code, subcontractor_id, project_id, work_package_id, scope_of_work, original_value,
          revised_value, retention_percent, gst_percent, tds_percent, mobilization_advance, start_date, end_date, status
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
        RETURNING *
      `, [
        record.id,
        record.workOrderCode,
        record.subcontractorId,
        record.projectId,
        record.workPackageId,
        record.scopeOfWork,
        record.originalValue,
        record.revisedValue,
        record.retentionPercent,
        record.gstPercent,
        record.tdsPercent,
        record.mobilizationAdvance,
        record.startDate,
        record.endDate,
        record.status,
      ]);

      for (const item of record.boqItems) {
        await client.query(`
          INSERT INTO boq_items (id, work_order_id, item_code, description, unit, quantity, rate, gst_percent, sequence_no)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        `, [item.id, record.id, item.itemCode, item.description, item.unit, item.quantity, item.rate, item.gstPercent, item.sequenceNo]);
      }

      await client.query('COMMIT');
      return hydrateWorkOrder(pool, result.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
  async update(pool, id, patch) {
    if (patch.revisedValue !== undefined) {
      await pool.query('UPDATE work_orders SET revised_value = $2, updated_at = now() WHERE id = $1', [id, patch.revisedValue]);
    }
    if (Array.isArray(patch.revisions) && patch.revisions.length > 0) {
      const revision = patch.revisions[patch.revisions.length - 1];
      await pool.query(`
        INSERT INTO work_order_revisions (id, work_order_id, revision_number, revised_value, reason, approved_by, approved_at)
        VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6)
        ON CONFLICT (work_order_id, revision_number) DO NOTHING
      `, [id, revision.revisionNumber, revision.revisedValue, revision.reason, revision.approvedBy, revision.approvedAt]);
    }
    const row = await this.find(pool, id);
    return row ? { ...row, ...patch } : null;
  },
};

adapters.measurementBooks = {
  async all(pool) {
    const result = await pool.query('SELECT * FROM measurement_books ORDER BY created_at DESC');
    return Promise.all(result.rows.map((row) => hydrateMeasurementBook(pool, row)));
  },
  async find(pool, id) {
    const result = await pool.query('SELECT * FROM measurement_books WHERE id = $1', [id]);
    return result.rows[0] ? hydrateMeasurementBook(pool, result.rows[0]) : null;
  },
  async count(pool) {
    const result = await pool.query('SELECT COUNT(*)::int AS count FROM measurement_books');
    return result.rows[0].count;
  },
  async insert(pool, record) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`
        INSERT INTO measurement_books (
          id, mb_number, project_id, work_order_id, subcontractor_id, site_location_id, measurement_date,
          period_start, period_end, submitted_by, status, remarks, submitted_at
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        RETURNING *
      `, [
        record.id,
        record.mbNumber,
        record.projectId,
        record.workOrderId,
        record.subcontractorId,
        record.siteLocationId,
        record.measurementDate,
        record.periodStart,
        record.periodEnd,
        record.submittedBy,
        record.status,
        record.remarks,
        record.submittedAt,
      ]);

      for (const item of record.items) {
        await client.query(`
          INSERT INTO measurement_book_items (
            id, measurement_book_id, boq_item_id, completed_quantity, unit, progress_percent, latitude, longitude,
            engineer_verified, remarks
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        `, [
          item.id,
          record.id,
          item.boqItemId,
          item.completedQuantity,
          item.unit,
          item.progressPercent,
          item.latitude,
          item.longitude,
          item.engineerVerified,
          item.remarks,
        ]);
      }

      await client.query('COMMIT');
      return hydrateMeasurementBook(pool, result.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
  async update(pool, id, patch) {
    const result = await pool.query(`
      UPDATE measurement_books
      SET status = COALESCE($2, status),
          submitted_at = COALESCE($3, submitted_at),
          verified_by = COALESCE($4, verified_by),
          verified_at = COALESCE($5, verified_at)
      WHERE id = $1
      RETURNING *
    `, [id, patch.status || null, patch.submittedAt || null, patch.verifiedBy || null, patch.verifiedAt || null]);
    return result.rows[0] ? hydrateMeasurementBook(pool, result.rows[0]) : null;
  },
};

adapters.bills = {
  async all(pool) {
    const result = await pool.query('SELECT * FROM bills ORDER BY created_at DESC');
    return Promise.all(result.rows.map((row) => hydrateBill(pool, row)));
  },
  async find(pool, id) {
    const result = await pool.query('SELECT * FROM bills WHERE id = $1', [id]);
    return result.rows[0] ? hydrateBill(pool, result.rows[0]) : null;
  },
  async count(pool) {
    const result = await pool.query('SELECT COUNT(*)::int AS count FROM bills');
    return result.rows[0].count;
  },
  async insert(pool, record) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`
        INSERT INTO bills (
          id, bill_number, bill_type, project_id, work_order_id, subcontractor_id, billing_period_start, billing_period_end,
          gross_amount, gst_amount, retention_amount, mobilization_advance_recovery, material_recovery, penalty_deduction,
          other_adjustments, tds_amount, net_payable, status, created_by
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        RETURNING *
      `, [
        record.id,
        record.billNumber,
        record.billType,
        record.projectId,
        record.workOrderId,
        record.subcontractorId,
        record.billingPeriodStart,
        record.billingPeriodEnd,
        record.summary.grossAmount,
        record.summary.gstAmount,
        record.summary.retentionAmount,
        record.summary.mobilizationAdvanceRecovery,
        record.summary.materialRecovery,
        record.summary.penaltyDeduction,
        record.summary.otherAdjustments,
        record.summary.tdsAmount,
        record.summary.netPayable,
        record.status,
        record.createdBy,
      ]);

      for (const item of record.items) {
        const boq = await client.query('SELECT id FROM boq_items WHERE work_order_id = $1 AND item_code = $2', [record.workOrderId, item.itemCode]);
        await client.query(`
          INSERT INTO bill_items (
            id, bill_id, boq_item_id, previous_billed_quantity, current_billed_quantity, cumulative_billed_quantity,
            balance_quantity, rate, taxable_amount, gst_percent, gst_amount, total_amount
          )
          VALUES (uuid_generate_v4(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        `, [
          record.id,
          boq.rows[0].id,
          item.previousBilledQuantity,
          item.currentBilledQuantity,
          item.cumulativeBilledQuantity,
          item.balanceQuantity,
          item.rate,
          item.taxableAmount,
          item.gstPercent,
          item.gstAmount,
          item.totalAmount,
        ]);
      }

      for (const measurementBookId of record.measurementBookIds) {
        await client.query('INSERT INTO bill_measurement_books (bill_id, measurement_book_id) VALUES ($1,$2)', [record.id, measurementBookId]);
      }

      for (const entry of record.accountingEntries) {
        await client.query(`
          INSERT INTO journal_entries (id, entry_number, bill_id, entry_date, account_code, debit_amount, credit_amount, narration)
          VALUES (uuid_generate_v4(), $1, $2, CURRENT_DATE, $3, $4, $5, $6)
        `, [
          `JE-${crypto.randomUUID()}`,
          record.id,
          entry.accountCode,
          entry.debitAmount,
          entry.creditAmount,
          entry.narration,
        ]);
      }

      await client.query('COMMIT');
      return hydrateBill(pool, result.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
  async update(pool, id, patch) {
    const result = await pool.query(`
      UPDATE bills
      SET status = COALESCE($2, status),
          submitted_at = COALESCE($3, submitted_at),
          approved_at = COALESCE($4, approved_at)
      WHERE id = $1
      RETURNING *
    `, [id, patch.status || null, patch.submittedAt || null, patch.approvedAt || null]);
    return result.rows[0] ? hydrateBill(pool, result.rows[0]) : null;
  },
};

adapters.approvals = {
  async all(pool) {
    const result = await pool.query('SELECT * FROM approval_history ORDER BY acted_at DESC');
    return result.rows.map(rowToApproval);
  },
  async find(pool, id) {
    const result = await pool.query('SELECT * FROM approval_history WHERE id = $1', [id]);
    return result.rows[0] ? rowToApproval(result.rows[0]) : null;
  },
  async count(pool) {
    const result = await pool.query('SELECT COUNT(*)::int AS count FROM approval_history');
    return result.rows[0].count;
  },
  async insert(pool, record) {
    const result = await pool.query(`
      INSERT INTO approval_history (id, entity_type, entity_id, approver_id, role_code, from_status, to_status, comments, rejection_reason, acted_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *
    `, [
      record.id,
      record.entityType,
      record.entityId,
      record.approverId,
      record.roleCode,
      record.fromStatus,
      record.toStatus,
      record.comments,
      record.rejectionReason || null,
      record.actedAt,
    ]);
    return rowToApproval(result.rows[0]);
  },
  async update() {
    return null;
  },
};

adapters.payments = {
  async all(pool) {
    const result = await pool.query('SELECT * FROM payment_vouchers ORDER BY created_at DESC');
    return result.rows.map(rowToPayment);
  },
  async find(pool, id) {
    const result = await pool.query('SELECT * FROM payment_vouchers WHERE id = $1', [id]);
    return result.rows[0] ? rowToPayment(result.rows[0]) : null;
  },
  async count(pool) {
    const result = await pool.query('SELECT COUNT(*)::int AS count FROM payment_vouchers');
    return result.rows[0].count;
  },
  async insert(pool, record) {
    const result = await pool.query(`
      INSERT INTO payment_vouchers (
        id, voucher_number, bill_id, subcontractor_id, payment_mode, payment_date, paid_amount,
        bank_reference, cheque_number, status, created_by, approved_by
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *
    `, [
      record.id,
      record.voucherNumber,
      record.billId,
      record.subcontractorId,
      record.paymentMode,
      record.paymentDate,
      record.paidAmount,
      record.bankReference,
      record.chequeNumber,
      record.status,
      record.createdBy,
      record.approvedBy,
    ]);
    return rowToPayment(result.rows[0]);
  },
  async update(pool, id, patch) {
    const fields = [];
    const values = [id];
    if (patch.status !== undefined) {
      fields.push(`status = $${values.push(patch.status)}`);
    }
    if (patch.approvedBy !== undefined) {
      fields.push(`approved_by = $${values.push(patch.approvedBy)}`);
    }
    if (patch.bankReference !== undefined) {
      fields.push(`bank_reference = $${values.push(patch.bankReference)}`);
    }
    if (patch.chequeNumber !== undefined) {
      fields.push(`cheque_number = $${values.push(patch.chequeNumber)}`);
    }
    if (fields.length === 0) {
      return this.find(pool, id);
    }
    const result = await pool.query(
      `UPDATE payment_vouchers SET ${fields.join(', ')} WHERE id = $1 RETURNING *`,
      values,
    );
    return result.rows[0] ? rowToPayment(result.rows[0]) : null;
  },
};

adapters.documents = {
  async all(pool) {
    const result = await pool.query('SELECT * FROM documents ORDER BY uploaded_at DESC');
    return result.rows.map(rowToDocument);
  },
  async find(pool, id) {
    const result = await pool.query('SELECT * FROM documents WHERE id = $1', [id]);
    return result.rows[0] ? rowToDocument(result.rows[0]) : null;
  },
  async count(pool) {
    const result = await pool.query('SELECT COUNT(*)::int AS count FROM documents');
    return result.rows[0].count;
  },
  async insert(pool, record) {
    await pool.query(`
      UPDATE documents
      SET is_current = FALSE
      WHERE entity_type = $1 AND entity_id = $2 AND document_type = $3 AND file_name = $4
    `, [record.entityType, record.entityId, record.documentType, record.fileName]);

    const result = await pool.query(`
      INSERT INTO documents (
        id, entity_type, entity_id, document_type, file_name, storage_key, version_number,
        expiry_date, uploaded_by, uploaded_at, is_current
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      RETURNING *
    `, [
      record.id,
      record.entityType,
      record.entityId,
      record.documentType,
      record.fileName,
      record.storageKey,
      record.versionNumber,
      record.expiryDate,
      record.uploadedBy,
      record.uploadedAt,
      record.isCurrent,
    ]);
    return rowToDocument(result.rows[0]);
  },
  async update() {
    return null;
  },
};

function hydrateWorkOrder(pool, row) {
  return Promise.all([
    pool.query('SELECT * FROM boq_items WHERE work_order_id = $1 ORDER BY sequence_no', [row.id]),
    pool.query('SELECT * FROM work_order_revisions WHERE work_order_id = $1 ORDER BY revision_number', [row.id]),
  ]).then(([boq, revisions]) => rowToWorkOrder(row, boq.rows.map(rowToBoqItem), revisions.rows));
}

function hydrateMeasurementBook(pool, row) {
  return pool.query(`
    SELECT mbi.*, bi.item_code, bi.description
    FROM measurement_book_items mbi
    JOIN boq_items bi ON bi.id = mbi.boq_item_id
    WHERE mbi.measurement_book_id = $1
  `, [row.id]).then((items) => rowToMeasurementBook(row, items.rows.map(rowToMeasurementBookItem)));
}

function hydrateBill(pool, row) {
  return Promise.all([
    pool.query(`
      SELECT bill_items.*, boq_items.item_code, boq_items.description, boq_items.unit, boq_items.quantity AS work_order_quantity
      FROM bill_items
      JOIN boq_items ON boq_items.id = bill_items.boq_item_id
      WHERE bill_items.bill_id = $1
    `, [row.id]),
    pool.query('SELECT measurement_book_id FROM bill_measurement_books WHERE bill_id = $1', [row.id]),
    pool.query('SELECT account_code, debit_amount, credit_amount, narration FROM journal_entries WHERE bill_id = $1', [row.id]),
  ]).then(([items, measurementBooks, journals]) => rowToBill(
    row,
    items.rows.map(rowToBillItem),
    measurementBooks.rows.map((mb) => mb.measurement_book_id),
    journals.rows.map((entry) => ({
      accountCode: entry.account_code,
      debitAmount: Number(entry.debit_amount),
      creditAmount: Number(entry.credit_amount),
      narration: entry.narration,
    }))
  ));
}

function dateOnly(value) {
  if (!value) {
    return null;
  }
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

module.exports = {
  createPostgresStore,
};
