# Role Permission Matrix

| Module Area | Admin | Project Manager | Site Engineer | Billing Engineer | Accounts Executive | Finance Manager | Subcontractor Portal User |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Subcontractor master create/update | Full | View | No | View | View | View | Own profile view |
| Blacklist subcontractor | Full | Recommend | No | No | No | Approve | No |
| Project assignment | Full | Full | View | View | View | View | View own |
| Work order create/update | Full | Full | View | View | View | Approve value changes | View own |
| Agreement upload | Full | Full | No | Upload | View | View | Upload own docs |
| MB entry create | No | View | Full | View | No | No | No |
| MB verification | No | Full | Submit only | View | No | No | No |
| Bill generation | No | View | No | Full | View | View | View own |
| Bill approval | No | Level 1 | No | Submit | Level 2 | Final approval | No |
| Deduction edit | No | Recommend | No | Draft | Full | Approve | View own |
| Vendor ledger | No | View project | No | View bill | Full | Full | View own |
| Payment voucher | No | View | No | No | Create | Approve | View own |
| Reports | Full | Project reports | Own MB | Billing reports | Finance reports | Full | Own reports |
| Document access | Full | Project documents | MB photos | Bill documents | Finance documents | Full | Own documents |
| Audit log | Full | Project scope | No | No | Finance scope | Full | No |
| Notification settings | Full | Own/team | Own | Own | Own | Own/team | Own |

## RBAC Notes

- Project-level permissions should be constrained by assigned projects.
- Finance approvals should require MFA.
- Bank detail updates should trigger audit events and optional dual approval.
- Subcontractor portal users should never see other vendors' commercial information.

