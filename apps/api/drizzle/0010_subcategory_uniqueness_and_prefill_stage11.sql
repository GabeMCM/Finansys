-- ============================================================================
-- Stage 11: Índices de Lookup Rápido para Unicidade e Prefill (TASK-014)
-- Nota: Preserva 100% dos registros legados anteriores sem falha de migração (RF-133.2)
-- ============================================================================

CREATE INDEX IF NOT EXISTS entries_subcat_month_lookup_idx
  ON financial_entries (organization_id, context_id, entry_kind, subcategory_id, competence_date)
  WHERE subcategory_id IS NOT NULL AND status <> 'CANCELLED';

CREATE INDEX IF NOT EXISTS rec_ctx_subcat_active_idx
  ON recurrence_rules (organization_id, context_id, entry_kind, subcategory_id)
  WHERE subcategory_id IS NOT NULL AND status = 'ACTIVE';
