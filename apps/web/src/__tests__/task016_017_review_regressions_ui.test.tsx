import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type {
  DreReportDto,
  FinancialEntryDto,
  PrintReportSnapshotDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { IgnoreEntryModal } from "@/features/ledger/EntryActionModals.tsx";
import { useRestoreEntry } from "@/features/ledger/useRestoreEntry.tsx";
import { PrintReportLayout } from "@/features/reporting/PrintReportLayout.tsx";
import { ledgerApi } from "@/shared/api/services.ts";
import type { CategoryViewDto } from "@/shared/api/services.ts";
import { AppUiError } from "@/shared/errors/humanizeError.ts";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { closeAllHelpTips } from "@/shared/ui/HelpTip.tsx";
import { InlineAccountCreateModal } from "@/shared/ui/InlineAccountCreateModal.tsx";
import { InlineCategoryCreatePopover } from "@/shared/ui/InlineCategoryCreatePopover.tsx";
import { InlinePaymentMethodModal } from "@/shared/ui/InlinePaymentMethodModal.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

afterEach(() => {
  closeAllHelpTips();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Regressões da revisão TASK-016/017", () => {
  it("Escape fecha só a camada superior, devolve foco ao acionador e depois fecha o pai", async () => {
    function Layers() {
      const [parent, setParent] = useState(false);
      const [child, setChild] = useState(false);
      const [counter, setCounter] = useState(0);
      return (
        <>
          <button onClick={() => setParent(true)}>Abrir painel</button>
          <Drawer
            open={parent}
            onClose={() => setParent(false)}
            title="Painel pai"
          >
            <button onClick={() => setChild(true)}>Abrir confirmação</button>
            <button onClick={() => setCounter(counter + 1)}>
              Atualizar pai {counter}
            </button>
          </Drawer>
          <Modal
            open={child}
            onClose={() => setChild(false)}
            title="Confirmação filha"
          >
            <input aria-label="Motivo" />
          </Modal>
        </>
      );
    }
    render(<Layers />);
    const openParent = screen.getByRole("button", { name: "Abrir painel" });
    openParent.focus();
    fireEvent.click(openParent);
    const openChild = screen.getByRole("button", { name: "Abrir confirmação" });
    await waitFor(() => expect(openChild).toHaveFocus());
    fireEvent.click(openChild);
    await waitFor(() => expect(screen.getByLabelText("Motivo")).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Atualizar pai 0" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Confirmação filha" }))
      .toBeNull();
    expect(screen.getByRole("dialog", { name: "Painel pai" }))
      .toBeInTheDocument();
    expect(openChild).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Painel pai" })).toBeNull();
    expect(openParent).toHaveFocus();
  });

  function RestoreHarness() {
    const { restoreEntry, restoreDialog } = useRestoreEntry();
    const [result, setResult] = useState("");
    return (
      <>
        <button
          onClick={() => {
            void restoreEntry("entry-closed-year").then((restored) => {
              setResult(restored ? "Restaurada" : "Cancelada");
            }).catch((error: Error) => setResult(error.message));
          }}
        >
          Restaurar
        </button>
        <output>{result}</output>
        {restoreDialog}
      </>
    );
  }

  const requiresReason = () =>
    new AppUiError("Informe a justificativa.", {
      code: "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
    });
  const restoredResponse = { data: {} } as Awaited<
    ReturnType<typeof ledgerApi.restoreEntry>
  >;

  it("pede motivo ao usuário autorizado, rejeita motivo curto e restaura com a justificativa", async () => {
    const restore = vi.spyOn(ledgerApi, "restoreEntry")
      .mockRejectedValueOnce(requiresReason())
      .mockResolvedValueOnce(restoredResponse);
    render(<RestoreHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    const reason = await screen.findByLabelText(
      "Motivo para alterar um ano já encerrado *",
    );
    fireEvent.change(reason, { target: { value: "abc" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar e restaurar" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("mín. 5 caracteres");
    expect(restore).toHaveBeenCalledTimes(1);
    fireEvent.change(reason, {
      target: { value: "  Correção autorizada do período  " },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar e restaurar" }),
    );
    await screen.findByText("Restaurada");
    expect(restore).toHaveBeenNthCalledWith(2, "entry-closed-year", {
      closedCycleOverrideReason: "Correção autorizada do período",
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("cancelar a justificativa não restaura nem comunica sucesso", async () => {
    const restore = vi.spyOn(ledgerApi, "restoreEntry").mockRejectedValue(
      requiresReason(),
    );
    render(<RestoreHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await screen.findByText("Cancelada");
    expect(restore).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Restaurada")).toBeNull();
  });

  it("negação de permissão não oferece campo de exceção nem reenvia a ação", async () => {
    const restore = vi.spyOn(ledgerApi, "restoreEntry").mockRejectedValue(
      new AppUiError(
        "Você não tem permissão para alterar este ano encerrado.",
        { code: "CLOSED_CYCLE_MODIFICATION_DENIED" },
      ),
    );
    render(<RestoreHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    await screen.findByText(
      "Você não tem permissão para alterar este ano encerrado.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it("ano aberto mantém restauração direta sem diálogo extra", async () => {
    const restore = vi.spyOn(ledgerApi, "restoreEntry").mockResolvedValue(
      restoredResponse,
    );
    render(<RestoreHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    await screen.findByText("Restaurada");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(restore).toHaveBeenCalledExactlyOnceWith("entry-closed-year");
  });

  it("MEDIO-016-01: PrintReportLayout participa de dialogLayer e não fecha antes de Drawer acima", () => {
    const drePayload: DreReportDto = {
      organizationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      contextIds: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
      currencyCode: "BRL",
      fromYearMonth: "2026-11",
      toYearMonth: "2026-11",
      months: ["2026-11"],
      granularity: "MONTHLY",
      mode: "EFFECTIVE_COMPETENCE",
      fxMode: "HISTORICAL_PERIOD",
      lines: [],
      monthlyMarginsBps: {},
      netMarginBps: null,
      appliedRates: [],
      missingExchangeRates: [],
      warnings: [],
    };
    const snapshot: PrintReportSnapshotDto = {
      reportType: "DRE",
      title: "DRE Gerencial",
      organizationName: "Empresa Exemplo",
      contextNames: ["Matriz"],
      currencyCode: "BRL",
      periodLabel: "Novembro/2026",
      generatedAt: "2026-11-30T14:22:00.000Z",
      generatedByName: "Ana Beatriz",
      payload: drePayload,
    };

    function PrintLayers() {
      const [showPrint, setShowPrint] = useState(true);
      const [showDrawer, setShowDrawer] = useState(false);
      return (
        <>
          <button onClick={() => setShowDrawer(true)}>Abrir painel</button>
          <PrintReportLayout
            snapshot={showPrint ? snapshot : null}
            onClose={() => setShowPrint(false)}
          />
          <Drawer
            open={showDrawer}
            onClose={() => setShowDrawer(false)}
            title="Lançamento rápido"
          >
            <div>Conteúdo</div>
          </Drawer>
        </>
      );
    }

    render(<PrintLayers />);
    const printDialog = screen.getByRole("dialog", {
      name: "Versão executiva para impressão",
    });
    expect(printDialog).toHaveAttribute("data-dialog-layer", "true");

    fireEvent.click(screen.getByRole("button", { name: "Abrir painel" }));
    expect(
      screen.getByRole("dialog", { name: "Lançamento rápido" }),
    ).toBeInTheDocument();

    // Evento já cancelado não deve fechar nenhuma camada
    const preventedEscape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    preventedEscape.preventDefault();
    window.dispatchEvent(preventedEscape);
    expect(
      screen.getByRole("dialog", { name: "Lançamento rápido" }),
    ).toBeInTheDocument();
    expect(printDialog).toBeInTheDocument();

    // 1º Escape fecha só o Drawer acima
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Lançamento rápido" }),
    ).toBeNull();
    expect(
      screen.getByRole("dialog", { name: "Versão executiva para impressão" }),
    ).toBeInTheDocument();

    // 2º Escape fecha a pré-visualização de impressão
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Versão executiva para impressão" }),
    ).toBeNull();
  });

  it("MEDIO-016-02: InlineCategoryCreatePopover fecha HelpTip antes de fechar a si mesmo e depois o Drawer pai", async () => {
    const parentCategory: CategoryViewDto = {
      id: "11111111-1111-4111-8111-111111111111",
      organizationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      contextId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      parentId: null,
      name: "Saúde",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      colorToken: null,
      iconName: null,
      sortOrder: 1,
      systemCode: null,
      allowMultipleMonthlyEntries: false,
      isActive: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    function CategoryLayers() {
      const [drawerOpen, setDrawerOpen] = useState(true);
      const [catOpen, setCatOpen] = useState(false);
      return (
        <ToastProvider>
          <Drawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            title="Novo Lançamento"
          >
            <button onClick={() => setCatOpen(true)}>+ Nova subcategoria</button>
            <InlineCategoryCreatePopover
              open={catOpen}
              contextId={parentCategory.contextId}
              nature="EXPENSE"
              parentCategory={parentCategory}
              onClose={() => setCatOpen(false)}
              onCreated={vi.fn()}
            />
          </Drawer>
        </ToastProvider>
      );
    }

    render(<CategoryLayers />);
    fireEvent.click(screen.getByRole("button", { name: "+ Nova subcategoria" }));

    const inlineDialog = await screen.findByRole("dialog", {
      name: /Nova subcategoria em "Saúde"/i,
    });
    expect(inlineDialog).toHaveAttribute("data-dialog-layer", "true");
    expect(
      screen.getByRole("button", { name: "Fechar criação rápida de categoria" }),
    ).toHaveAttribute("data-dialog-close", "true");

    const nameInput = screen.getByLabelText(/^Nome/i);
    fireEvent.change(nameInput, { target: { value: "Farmácias" } });

    const helpBtn = screen.getByRole("button", { name: "Ajuda contextual" });
    fireEvent.click(helpBtn);
    expect(
      screen.getByRole("dialog", { name: /Guia:/i }),
    ).toBeInTheDocument();

    // 1º Escape fecha somente o balão HelpTip e preserva o texto digitado
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /^Guia:/i })).toBeNull();
    expect(
      screen.getByRole("dialog", { name: /Nova subcategoria em "Saúde"/i }),
    ).toBeInTheDocument();
    expect((screen.getByLabelText(/^Nome/i) as HTMLInputElement).value).toBe(
      "Farmácias",
    );

    // 2º Escape fecha apenas o popover inline, preservando o Drawer pai
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Nova subcategoria em "Saúde"/i }),
    ).toBeNull();
    expect(
      screen.getByRole("dialog", { name: "Novo Lançamento" }),
    ).toBeInTheDocument();

    // 3º Escape fecha o Drawer pai
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Novo Lançamento" }),
    ).toBeNull();
  });

  it("MEDIO-016-02: InlineAccountCreateModal e InlinePaymentMethodModal respeitam dialogLayer quando há camada acima", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: [],
            meta: { requestId: "req_test", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        )
      ),
    );

    function InlineModalsStack() {
      const [accOpen, setAccOpen] = useState(true);
      const [pmOpen, setPmOpen] = useState(false);
      const [topModalOpen, setTopModalOpen] = useState(false);
      return (
        <AuthProvider>
          <FinanceWorkspaceProvider>
            <ToastProvider>
              <button onClick={() => setPmOpen(true)}>Abrir forma</button>
              <button onClick={() => setTopModalOpen(true)}>Abrir topo</button>
              <InlineAccountCreateModal
                open={accOpen}
                contextId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
                onClose={() => setAccOpen(false)}
                onCreated={vi.fn()}
              />
              <InlinePaymentMethodModal
                open={pmOpen}
                accountId="dddddddd-dddd-4ddd-8ddd-dddddddddddd"
                onClose={() => setPmOpen(false)}
                onCreated={vi.fn()}
              />
              <Modal
                open={topModalOpen}
                onClose={() => setTopModalOpen(false)}
                title="Confirmação superior"
              >
                <div>Topo</div>
              </Modal>
            </ToastProvider>
          </FinanceWorkspaceProvider>
        </AuthProvider>
      );
    }

    render(<InlineModalsStack />);
    const accDialog = screen.getByRole("dialog", {
      name: /Cadastrar conta \/ banco rápido/i,
    });
    expect(accDialog).toHaveAttribute("data-dialog-layer", "true");

    fireEvent.click(screen.getByRole("button", { name: "Abrir forma" }));
    const pmDialog = screen.getByRole("dialog", {
      name: /Cadastrar forma de pagamento/i,
    });
    expect(pmDialog).toHaveAttribute("data-dialog-layer", "true");

    fireEvent.click(screen.getByRole("button", { name: "Abrir topo" }));
    expect(
      screen.getByRole("dialog", { name: "Confirmação superior" }),
    ).toBeInTheDocument();

    // 1º Escape fecha só a confirmação superior
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Confirmação superior" }),
    ).toBeNull();
    expect(pmDialog).toBeInTheDocument();
    expect(accDialog).toBeInTheDocument();

    // 2º Escape fecha só a forma de pagamento
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Cadastrar forma de pagamento/i }),
    ).toBeNull();
    expect(accDialog).toBeInTheDocument();

    // 3º Escape fecha a conta inline
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Cadastrar conta \/ banco rápido/i }),
    ).toBeNull();
  });

  it("MEDIO-017-03: IgnoreEntryModal bloqueia fechamento e reenvio durante submitting e usa apenas o código estruturado da API", async () => {
    const sampleEntry: FinancialEntryDto = {
      id: "30303030-3030-4030-8030-303030303030",
      organizationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      contextId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      entryKind: "EXPENSE",
      originType: "MANUAL",
      description: "Visita Técnica",
      isDescriptionAutoDerived: false,
      notes: null,
      currencyCode: "BRL",
      plannedAmountMinor: 25_000,
      settledAmountMinor: 0,
      remainingAmountMinor: 25_000,
      categoryId: "11111111-1111-4111-8111-111111111111",
      categoryName: "Serviços",
      subcategoryId: null,
      subcategoryName: null,
      costCenterId: null,
      expectedAccountId: null,
      expectedPaymentMethodId: null,
      expectedPaymentMethodName: null,
      lastSettledAccountId: null,
      settledAccountIds: [],
      lastSettledPaymentMethodId: null,
      lastSettledPaymentMethodName: null,
      paymentMethodId: null,
      paymentMethodName: null,
      competenceDate: "2025-11-01",
      dueDate: "2025-11-20",
      lastSettlementDate: null,
      status: "PENDING",
      effectiveStatus: "PENDING",
      dreEligible: true,
      recurrenceRuleId: null,
      isRecurrenceOverride: false,
      commitmentId: null,
      commitmentInstallmentNo: null,
      annualCycleId: null,
      amountMode: "FIXED",
      indexation: null,
      createdByUserId: "99999999-9999-4999-8999-999999999999",
      cancelledAt: null,
      cancellationReason: null,
      ignoredAt: null,
      ignoredByUserId: null,
      ignoredByUserName: null,
      ignoredReason: null,
      statusBeforeIgnore: null,
      createdAt: "2025-11-01T00:00:00.000Z",
      updatedAt: "2025-11-01T00:00:00.000Z",
    };

    let rejectFirst: ((err: unknown) => void) | null = null;
    const pendingPromise = new Promise<
      Awaited<ReturnType<typeof ledgerApi.ignoreEntry>>
    >((_resolve, reject) => {
      rejectFirst = reject;
    });

    const ignoreSpy = vi.spyOn(ledgerApi, "ignoreEntry")
      .mockReturnValueOnce(pendingPromise)
      .mockRejectedValueOnce(
        new AppUiError("Justificativa exigida pela política.", {
          code: "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
        }),
      )
      .mockResolvedValueOnce({
        data: { ...sampleEntry, status: "IGNORED", effectiveStatus: "IGNORED" },
      } as Awaited<ReturnType<typeof ledgerApi.ignoreEntry>>);

    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(
      <IgnoreEntryModal
        entry={sampleEntry}
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    );

    const confirmBtn = screen.getByRole("button", {
      name: "Confirmar e ignorar",
    });
    const backBtn = screen.getByRole("button", { name: "Voltar" });
    const closeBtn = screen.getByRole("button", { name: "Fechar janela" });
    const form = screen.getByLabelText(/Motivo \(opcional\)/i).closest("form")!;

    // Dispara envio pendente
    fireEvent.click(confirmBtn);
    expect(ignoreSpy).toHaveBeenCalledTimes(1);
    expect(backBtn).toBeDisabled();

    // Tenta reenviar e fechar enquanto submitting === true
    fireEvent.click(confirmBtn);
    fireEvent.submit(form);
    fireEvent.click(backBtn);
    fireEvent.click(closeBtn);
    fireEvent.keyDown(window, { key: "Escape" });

    expect(ignoreSpy).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    // Erro com substring PT-BR mas código diferente NÃO abre campo de exceção
    rejectFirst!(
      new AppUiError(
        "Falha ao gravar referência de ano já encerrado com intervenção excepcional.",
        { code: "CLOSED_CYCLE_MODIFICATION_DENIED" },
      ),
    );
    await screen.findByRole("alert");
    expect(
      screen.queryByLabelText(/Motivo para alterar um ano já encerrado/i),
    ).toBeNull();
    expect(backBtn).not.toBeDisabled();

    // Código estruturado CLOSED_CYCLE_JUSTIFICATION_REQUIRED abre campo mesmo sem substring PT-BR
    fireEvent.click(confirmBtn);
    const overrideInput = await screen.findByLabelText(
      /Motivo para alterar um ano já encerrado/i,
    );
    fireEvent.change(overrideInput, {
      target: { value: "Ajuste contábil autorizado" },
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(ignoreSpy).toHaveBeenNthCalledWith(3, sampleEntry.id, {
      reason: undefined,
      closedCycleOverrideReason: "Ajuste contábil autorizado",
    });
  });
});
