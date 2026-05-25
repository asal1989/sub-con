# ERP Workflow Diagrams

## Measurement To Billing

```mermaid
flowchart LR
    A["Site Engineer enters MB with quantity, photos, geo-tag"] --> B["Engineer submits for approval"]
    B --> C{"Project Manager review"}
    C -->|Approved| D["Billing Team selects approved MB entries"]
    C -->|Rejected| E["Returned with reason"]
    E --> A
    D --> F["Generate RA / Final / Extra / Advance Bill"]
    F --> G["Accounts validates tax and deductions"]
    G --> H{"Finance Head approval"}
    H -->|Approved| I["Payment voucher and ledger posting"]
    H -->|Rejected| J["Bill returned with comments"]
    J --> F
```

## Work Order Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Active: Approved scope and rates
    Active --> Revised: Change order / revised value
    Revised --> Active: Revision approved
    Active --> Completed: Work scope completed
    Completed --> FinalBilled: Final bill approved
    FinalBilled --> Closed: Payment settled
    Active --> Suspended: Compliance or performance issue
    Suspended --> Active: Restored
    Suspended --> Terminated: Contract ended
```

## Approval Workflow

```mermaid
sequenceDiagram
    participant SE as Site Engineer
    participant PM as Project Manager
    participant BT as Billing Team
    participant AC as Accounts Team
    participant FH as Finance Head
    participant ERP as ERP Notifications

    SE->>PM: Submit measurement book
    ERP-->>PM: Pending measurement approval
    PM->>BT: Approve measurement
    BT->>AC: Submit generated bill
    ERP-->>AC: Pending accounts validation
    AC->>FH: Forward validated bill
    ERP-->>FH: Pending finance approval
    FH->>AC: Approve for payment
    AC->>ERP: Post voucher and update payable
```

## Payment Flow

```mermaid
flowchart TD
    A["Finance-approved bill"] --> B["Create payable"]
    B --> C["Apply payment mode"]
    C --> D{"Mode"}
    D --> E["Bank Transfer"]
    D --> F["Cheque"]
    D --> G["UPI"]
    D --> H["Cash"]
    E --> I["Payment voucher"]
    F --> I
    G --> I
    H --> I
    I --> J["Vendor ledger update"]
    J --> K["Outstanding and aging refresh"]
```

