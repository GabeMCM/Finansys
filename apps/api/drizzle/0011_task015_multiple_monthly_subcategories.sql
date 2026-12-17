-- ============================================================================
-- Stage 12 (TASK-015): Subcategorias com Múltiplos Lançamentos Mensais (PD-01=A)
-- Nota: Preserva todas as subcategorias existentes e novas como únicas por padrão.
-- ============================================================================

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS allow_multiple_monthly_entries BOOLEAN NOT NULL DEFAULT FALSE;
