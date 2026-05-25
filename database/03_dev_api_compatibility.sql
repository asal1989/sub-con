-- Development compatibility changes for the lightweight API scaffold.
-- Full JWT authentication can later make these fields mandatory again.

ALTER TABLE measurement_books
    ALTER COLUMN submitted_by DROP NOT NULL;

ALTER TABLE approval_history
    ALTER COLUMN approver_id DROP NOT NULL;

