'use strict';

function createInMemoryStore(seed = {}) {
  const collections = {
    subcontractors: [],
    projects: [],
    workOrders: [],
    measurementBooks: [],
    bills: [],
    approvals: [],
    payments: [],
    documents: [],
    auditLogs: [],
    notifications: [],
    notificationReads: [],
    rolePermissions: [],
    ...seed,
  };

  return {
    all(name) {
      return collections[name] || [];
    },
    find(name, id) {
      return this.all(name).find((record) => record.id === id);
    },
    findByEmail(name, email) {
      return this.all(name).find((record) => String(record.email).toLowerCase() === String(email).toLowerCase());
    },
    insert(name, record) {
      collections[name].push(record);
      return record;
    },
    update(name, id, patch) {
      const records = this.all(name);
      const index = records.findIndex((record) => record.id === id);
      if (index === -1) {
        return null;
      }
      records[index] = {
        ...records[index],
        ...patch,
      };
      return records[index];
    },
    where(name, predicate) {
      return this.all(name).filter(predicate);
    },
    count(name) {
      return this.all(name).length;
    },
    snapshot() {
      return JSON.parse(JSON.stringify(collections));
    },
  };
}

module.exports = {
  createInMemoryStore,
};
