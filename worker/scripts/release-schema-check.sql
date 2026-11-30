-- Read-only. Every ready column must be 1. This checks the effective schema,
-- not the migration ledger; an operator must inspect both.
SELECT 'required_tables' AS gate, COUNT(*) = 6 AS ready
FROM sqlite_schema WHERE type = 'table' AND name IN (
  'child_objects', 'qr_credentials', 'game_contribute_buckets',
  'game_season_usage_counters', 'relationship_edges', 'player_credentials'
);
SELECT 'qr_child_scope' AS gate, EXISTS (
  SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'qr_credentials'
    AND instr(lower(sql), 'scope in (''card'', ''print_artifact'', ''child_object'')') > 0
    AND instr(lower(sql), 'scope = ''child_object'' and object_id is not null and print_artifact_id is null') > 0
) AND EXISTS (SELECT 1 FROM pragma_table_info('qr_credentials') WHERE name = 'object_id') AS ready;
SELECT 'qr_indexes' AS gate, COUNT(*) = 2 AS ready FROM sqlite_schema WHERE type = 'index' AND tbl_name = 'qr_credentials'
  AND (name = 'idx_qr_credentials_object_id' OR
    (name = 'idx_qr_one_active_card_scope' AND instr(lower(sql), 'create unique index') = 1
      AND instr(lower(sql), 'where scope = ''card'' and status = ''active''') > 0));
SELECT 'live_control_challenges_qr_fk' AS gate, EXISTS (
  SELECT 1 FROM pragma_foreign_key_list('live_control_challenges')
  WHERE "from" = 'qr_id' AND "table" = 'qr_credentials' AND "to" = 'qr_id'
) AS ready;
SELECT 'relationship_unlock_kind' AS gate, EXISTS (
  SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'relationship_edges' AND instr(sql, '''unlocks''') > 0
) AS ready;
SELECT 'player_season_uniqueness' AS gate, EXISTS (
  SELECT 1 FROM pragma_index_list('player_credentials') AS i
  WHERE i."unique" = 1 AND (
    SELECT group_concat(name, ',') FROM (SELECT name FROM pragma_index_info(i.name) ORDER BY seqno)
  ) = 'public_key_base58,season_id'
) AS ready;
SELECT 'foreign_key_integrity' AS gate, NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check) AS ready;
