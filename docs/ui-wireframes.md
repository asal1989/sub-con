# UI Wireframes

## Navigation

```text
Sidebar
| Dashboard
| Subcontractors
| Projects
| Work Orders
| Measurement Books
| Bills
| Approvals
| Payments
| Reports
| Documents
| Settings
```

## Dashboard

```text
+--------------------------------------------------------------------------------+
| Subcontractor Billing Dashboard                         [Project] [Date Range] |
+----------------------+----------------------+----------------------+------------+
| Total Liabilities    | Pending Bills        | Overdue Payments     | Budget Use |
| INR 12.4 Cr          | 38                   | INR 1.1 Cr           | 76%        |
+----------------------+----------------------+----------------------+------------+
| Work Completion Status                 | Cost vs Budget                         |
| [Project progress bars]                | [Line/bar chart]                       |
+----------------------------------------+----------------------------------------+
| Pending Approvals                      | Vendor Performance                     |
| Bill ID | Vendor | Age | Status        | Vendor | Quality | Delay | Rating      |
+----------------------------------------+----------------------------------------+
```

## Subcontractor Master

```text
+--------------------------------------------------------------------------------+
| Subcontractors                                      [Search] [Trade] [Status]   |
+--------------------------------------------------------------------------------+
| ID | Company | Trade | Contact | GST | PAN | Contract End | Status | Actions    |
+--------------------------------------------------------------------------------+
| SC-001 | Apex Electrical | Electrical | Ravi | ... | ... | 31-Mar-2027 | Active |
+--------------------------------------------------------------------------------+

Create/Edit Drawer
| Company Details
| Statutory Details
| Address
| Bank Details
| Trade And Contract
| Documents
```

## Measurement Book Entry

```text
+--------------------------------------------------------------------------------+
| New Measurement Book Entry                                                     |
+--------------------------------------------------------------------------------+
| Project          [Select]        Work Order        [Select]                    |
| BOQ Item         [Select]        Site Location     [Select]                    |
| Measurement Date [Date]          Unit              [Auto]                      |
| Quantity         [Number]        Progress %        [Auto/manual]               |
| Geo Location     [Capture]       Photos            [Upload]                    |
| Remarks          [Textarea]                                                   |
|                                      [Save Draft] [Submit for Approval]        |
+--------------------------------------------------------------------------------+
```

## RA Bill Generation

```text
+--------------------------------------------------------------------------------+
| Generate Bill                                         [RA] [Final] [Advance]    |
+--------------------------------------------------------------------------------+
| Subcontractor [Select] Project [Select] Work Order [Select] Billing Period     |
+--------------------------------------------------------------------------------+
| Item | WO Qty | Previous | Current | Cumulative | Balance | Rate | Amount      |
| ...                                                                            |
+--------------------------------------------------------------------------------+
| Gross Amount                                      INR 0.00                     |
| GST                                               INR 0.00                     |
| Retention                                         INR 0.00                     |
| Mobilization Advance Recovery                     INR 0.00                     |
| Material Recovery                                 INR 0.00                     |
| Penalty                                           INR 0.00                     |
| TDS                                               INR 0.00                     |
| Net Payable                                       INR 0.00                     |
|                                                [Preview PDF] [Submit]          |
+--------------------------------------------------------------------------------+
```

## Approval Screen

```text
+--------------------------------------------------------------------------------+
| Approval Queue                                         [Role] [Status] [Age]    |
+--------------------------------------------------------------------------------+
| Ref | Type | Vendor | Project | Amount | Submitted By | Age | Action           |
+--------------------------------------------------------------------------------+
| BILL-104 | RA Bill | Apex Electrical | Tower A | INR 8.2 L | Neha | 2d | Review |
+--------------------------------------------------------------------------------+

Review Panel
| Summary
| Supporting MB Entries
| Deductions And Taxes
| Documents
| Approval History
| Comments
| [Approve] [Reject With Reason]
```

