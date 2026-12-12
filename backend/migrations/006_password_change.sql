ALTER TABLE administration_events DROP CONSTRAINT administration_events_operation_check;
ALTER TABLE administration_events ADD CONSTRAINT administration_events_operation_check
    CHECK (operation IN ('account','register','relocate','thresholds','password'));
