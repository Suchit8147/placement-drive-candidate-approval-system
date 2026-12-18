SET @assigned_priority_column_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Applications'
    AND COLUMN_NAME = 'assigned_priority'
);

SET @assigned_priority_migration := IF(
  @assigned_priority_column_exists = 0,
  'ALTER TABLE Applications ADD COLUMN assigned_priority TINYINT UNSIGNED NULL AFTER current_round_id',
  'SELECT ''Applications.assigned_priority already exists'' AS migration_status'
);

PREPARE assigned_priority_statement FROM @assigned_priority_migration;
EXECUTE assigned_priority_statement;
DEALLOCATE PREPARE assigned_priority_statement;
