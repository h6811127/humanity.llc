-- Read-only. Every ready column must be 1. This checks the effective schema,
-- not the migration ledger; an operator must inspect both.
SELECT 'required_tables' AS gate, COUNT(*) = 6 AS ready
FROM sqlite_schema WHERE type = 'table' AND name IN (
  'child_objects', 'qr_credentials', 'game_contribute_buckets',
  'game_season_usage_counters', 'relationship_edges', 'player_credentials'
)
UNION ALL
SELECT 'qr_child_scope', EXISTS (
  SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'qr_credentials'
    AND lower(sql) LIKE '%scope in (%''child_object''%'
    AND lower(sql) LIKE '%scope = ''child_object'' and object_id is not null and print_artifact_id is null%'
) AND EXISTS (SELECT 1 FROM pragma_table_info('qr_credentials') WHERE name = 'object_id')
UNION ALL
SELECT 'qr_indexes', COUNT(*) = 2 FROM sqlite_schema WHERE type = 'index' AND tbl_name = 'qr_credentials'
  AND (name = 'idx_qr_credentials_object_id' OR
    (name = 'idx_qr_one_active_card_scope' AND lower(sql) LIKE 'create unique index%where scope = ''card'' and status = ''active''%'))
UNION ALL
SELECT 'live_control_challenges_qr_fk', EXISTS (
  SELECT 1 FROM pragma_foreign_key_list('live_control_challenges')
  WHERE "from" = 'qr_id' AND "table" = 'qr_credentials' AND "to" = 'qr_id'
)
UNION ALL
SELECT 'relationship_unlock_kind', EXISTS (
  SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'relationship_edges' AND sql LIKE '%''unlocks''%'
)
UNION ALL
SELECT 'player_season_uniqueness', EXISTS (
  SELECT 1 FROM pragma_index_list('player_credentials') AS i
  WHERE i."unique" = 1 AND (
    SELECT group_concat(name, ',') FROM (SELECT name FROM pragma_index_info(i.name) ORDER BY seqno)
  ) = 'public_key_base58,season_id'
)
UNION ALL
SELECT 'foreign_key_integrity', NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check);
