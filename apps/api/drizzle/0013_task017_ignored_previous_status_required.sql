-- TASK-017 / MÉDIO-017-02: NULL não pode representar o estado anterior.
-- Migração posterior à 0012 para também corrigir bancos que já a aplicaram.
-- O runner executa este arquivo e seu registro em uma única transação.
-- Dados históricos inválidos fazem a validação falhar sem alterar dados ou
-- substituir permanentemente a constraint anterior. Não inferir PLANNED/PENDING.
ALTER TABLE financial_entries
  DROP CONSTRAINT financial_entries_ignored_consistency_chk,
  ADD CONSTRAINT financial_entries_ignored_consistency_chk
    CHECK (
      (
        status <> 'IGNORED'
        AND status_before_ignore IS NULL
        AND ignored_at IS NULL
        AND ignored_by_user_id IS NULL
        AND ignored_reason IS NULL
      )
      OR (
        status = 'IGNORED'
        AND status_before_ignore IS NOT NULL
        AND status_before_ignore IN ('PLANNED', 'PENDING')
        AND settled_amount_minor = 0
        AND ignored_at IS NOT NULL
        AND ignored_by_user_id IS NOT NULL
        AND (ignored_reason IS NULL OR char_length(ignored_reason) <= 500)
      )
    );
