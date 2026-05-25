'use strict';

function daysUntil(dateValue) {
  if (!dateValue) {
    return null;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);
  return Math.ceil((date - today) / (1000 * 60 * 60 * 24));
}

async function generateNotifications(store, user) {
  const [measurementBooks, bills, subcontractors, documents, payments, projects] = await Promise.all([
    store.all('measurementBooks'),
    store.all('bills'),
    store.all('subcontractors'),
    store.all('documents'),
    store.all('payments'),
    store.all('projects'),
  ]);

  const notifications = [];

  for (const mb of measurementBooks.filter((item) => item.status === 'SUBMITTED')) {
    notifications.push(dynamicNotification({
      id: `pending-mb-${mb.id}`,
      channel: 'ERP_CENTER',
      subject: `Measurement approval pending: ${mb.mbNumber}`,
      message: `Measurement book ${mb.mbNumber} is waiting for project manager approval.`,
      entityType: 'MEASUREMENT_BOOK',
      entityId: mb.id,
      severity: 'warning',
      roleTargets: ['ADMIN', 'PROJECT_MANAGER'],
    }));
  }

  for (const bill of bills.filter((item) => item.status === 'SUBMITTED')) {
    notifications.push(dynamicNotification({
      id: `pending-bill-${bill.id}`,
      channel: 'ERP_CENTER',
      subject: `Bill approval pending: ${bill.billNumber}`,
      message: `Bill ${bill.billNumber} is waiting for accounts or finance approval.`,
      entityType: 'BILL',
      entityId: bill.id,
      severity: 'warning',
      roleTargets: ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER'],
    }));
  }

  for (const subcontractor of subcontractors) {
    const days = daysUntil(subcontractor.contractEndDate);
    if (days !== null && days <= 30) {
      notifications.push(dynamicNotification({
        id: `contract-expiry-${subcontractor.id}`,
        channel: 'ERP_CENTER',
        subject: `Contract ${days < 0 ? 'expired' : 'expiring'}: ${subcontractor.companyName}`,
        message: `${subcontractor.companyName} contract ${days < 0 ? 'expired' : 'expires'} on ${subcontractor.contractEndDate}.`,
        entityType: 'SUBCONTRACTOR',
        entityId: subcontractor.id,
        severity: days < 0 ? 'danger' : 'warning',
        roleTargets: ['ADMIN', 'PROJECT_MANAGER'],
      }));
    }
  }

  for (const doc of documents) {
    const days = daysUntil(doc.expiryDate);
    if (days !== null && days <= 30) {
      notifications.push(dynamicNotification({
        id: `document-expiry-${doc.id}`,
        channel: 'ERP_CENTER',
        subject: `Document ${days < 0 ? 'expired' : 'expiring'}: ${doc.fileName}`,
        message: `${doc.documentType} document ${doc.fileName} ${days < 0 ? 'expired' : 'expires'} on ${doc.expiryDate}.`,
        entityType: 'DOCUMENT',
        entityId: doc.id,
        severity: days < 0 ? 'danger' : 'warning',
        roleTargets: ['ADMIN', 'PROJECT_MANAGER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER'],
      }));
    }
  }

  const totalLiabilities = bills.filter((bill) => bill.status === 'APPROVED').reduce((total, bill) => total + bill.summary.netPayable, 0);
  const totalPaid = payments.reduce((total, payment) => total + payment.paidAmount, 0);
  const outstanding = totalLiabilities - totalPaid;
  if (outstanding > 0) {
    notifications.push(dynamicNotification({
      id: 'outstanding-payable',
      channel: 'ERP_CENTER',
      subject: 'Outstanding payable balance',
      message: `Current subcontractor outstanding payable is INR ${outstanding.toFixed(2)}.`,
      entityType: 'PAYMENT',
      entityId: null,
      severity: 'info',
      roleTargets: ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER'],
    }));
  }

  for (const project of projects) {
    const billed = bills
      .filter((bill) => bill.projectId === project.id && bill.status === 'APPROVED')
      .reduce((total, bill) => total + bill.summary.netPayable, 0);
    if (project.budgetAmount > 0 && billed > project.budgetAmount) {
      notifications.push(dynamicNotification({
        id: `budget-overrun-${project.id}`,
        channel: 'ERP_CENTER',
        subject: `Budget overrun: ${project.name}`,
        message: `${project.name} has billed INR ${billed.toFixed(2)} against budget INR ${project.budgetAmount.toFixed(2)}.`,
        entityType: 'PROJECT',
        entityId: project.id,
        severity: 'danger',
        roleTargets: ['ADMIN', 'PROJECT_MANAGER', 'FINANCE_MANAGER'],
      }));
    }
  }

  const readStatuses = await store.all('notificationReads');
  const userReads = new Set(readStatuses.filter((item) => item.userId === user.id).map((item) => item.notificationId));
  return notifications
    .filter((item) => item.roleTargets.includes(user.roleCode))
    .map((item) => ({
      ...item,
      recipientUserId: user.id,
      status: userReads.has(item.id) ? 'READ' : 'UNREAD',
      readAt: userReads.has(item.id) ? readStatuses.find((read) => read.userId === user.id && read.notificationId === item.id)?.readAt : null,
    }));
}

function dynamicNotification(input) {
  return {
    ...input,
    scheduledAt: new Date().toISOString(),
    sentAt: null,
  };
}

module.exports = {
  generateNotifications,
};

