import type {
  CardPaymentKind,
  CardPaymentStatus,
  CloseInvoiceRequest,
  CloseInvoiceResponse,
  ConfirmRolloverRequest,
  ConfirmRolloverResponse,
  CreateInvoiceCreditRequest,
  CreditCardInvoiceDetailDto,
  CreditCardInvoiceItemDto,
  CreditCardInvoiceSummaryDto,
  CreditCardPaymentDto,
  FinancialWarning,
  FxAdjustmentEntry,
  FxReconciliationRequest,
  ListCardInvoicesQuery,
  PayInvoiceRequest,
  PayInvoiceResponse,
  ReopenInvoiceRequest,
  ReverseCardPaymentResponse,
  RolloverPreviewDto,
  RolloverPreviewRequest,
} from "@finance/contracts";
import { CivilDate, Money } from "@finance/money";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import { executeIdempotent } from "../../../shared/application/idempotency.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { loadPaymentMethodNamesByIdsInTx } from "../../ledger/application/payment-method-helper.ts";
import type { LedgerService } from "../../ledger/application/ledger-service.ts";
import { financialAccounts } from "../../ledger/infrastructure/schema.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import type { UncoveredReserveEvaluatorPort } from "../../reserves/application/reserve-ports.ts";
import type { ReserveService } from "../../reserves/application/reserve-service.ts";
import { financialReserves } from "../../reserves/infrastructure/schema.ts";
import {
  addCalendarMonths,
  formatReferenceYearMonth,
} from "../domain/invoice-cycle-resolver.ts";
import { computeSuggestedRolloverCharges } from "../domain/rollover-calculator.ts";
import type { CreditRepository } from "../infrastructure/credit-repository.ts";
import {
  creditCardInvoiceItems,
  creditCardInvoices,
  creditCardPayments,
  creditCardPurchases,
  type creditCards,
} from "../infrastructure/schema.ts";
import {
  buildLimitExceededWarning,
  type CreditCardService,
  toCreditCardDto,
  toInvoiceItemDto,
} from "./credit-card-service.ts";

function toPaymentDto(
  row: typeof creditCardPayments.$inferSelect,
  extras?: {
    accountName?: string | null;
    reserveName?: string | null;
    paymentMethodName?: string | null;
  },
): CreditCardPaymentDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    creditCardId: row.creditCardId,
    invoiceId: row.invoiceId,
    accountId: row.accountId,
    accountName: extras?.accountName ?? null,
    ledgerMovementId: row.ledgerMovementId,
    reserveId: row.reserveId ?? null,
    reserveName: extras?.reserveName ?? null,
    reserveMovementId: row.reserveMovementId ?? null,
    amountMinor: Number(row.amountMinor),
    currencyCode: row.currencyCode.trim(),
    paymentDate: row.paymentDate,
    paymentKind: row.paymentKind as CardPaymentKind,
    paymentMethodId: row.paymentMethodId ?? null,
    paymentMethodName: extras?.paymentMethodName ?? null,
    notes: row.notes ?? null,
    status: row.status as CardPaymentStatus,
    reversedAt: row.reversedAt ? row.reversedAt.toISOString() : null,
    reversalReason: row.reversalReason ?? null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

export class InvoiceService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly creditRepo: CreditRepository,
    private readonly creditCardService: CreditCardService,
    private readonly ledgerService: LedgerService,
    private readonly reserveService: ReserveService,
    private readonly uncoveredEvaluator?: UncoveredReserveEvaluatorPort,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  private async getContextTodayInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<string> {
    const rows = await tx.db
      .select({ timezone: financialContexts.timezone })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    return this.clock.today(rows[0]?.timezone ?? "America/Sao_Paulo")
      .toString();
  }

  private async findInvoiceOrAuditAnomaly(
    tx: TenantTransaction,
    invoiceId: string,
    forUpdate = false,
  ): Promise<typeof creditCardInvoices.$inferSelect> {
    const inv = await this.creditRepo.findInvoiceByIdInTx(
      tx,
      invoiceId,
      forUpdate,
    );
    if (!inv) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "credit_card_invoice",
        entityId: invoiceId,
      });
      throw new ResourceNotFoundError("Fatura do cartão não encontrada.");
    }
    return inv;
  }

  private async findChargesCategoryIdInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<string> {
    const sysRows = await tx.db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, contextId),
          eq(categories.systemCode, "CREDIT_CARD_CHARGES"),
        ),
      )
      .limit(1);
    if (sysRows[0]) return sysRows[0].id;

    const fallback = await tx.db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, contextId),
          eq(categories.nature, "EXPENSE"),
          eq(categories.isActive, true),
        ),
      )
      .limit(1);
    if (!fallback[0]) {
      throw new DomainInvariantError(
        "Nenhuma categoria de despesa ativa encontrada no contexto para classificar os encargos de rolagem.",
      );
    }
    return fallback[0].id;
  }

  private async applyFxAdjustmentsInTx(
    tx: TenantTransaction,
    invoice: typeof creditCardInvoices.$inferSelect,
    adjustments: readonly FxAdjustmentEntry[],
    today: string,
  ): Promise<void> {
    if (adjustments.length === 0) return;
    if (invoice.status !== "OPEN" && invoice.status !== "CLOSED") {
      throw new DomainInvariantError(
        "A conferência cambial só pode ser aplicada em faturas abertas ou fechadas ainda sem pagamentos ou rolagem.",
        "INVOICE_IMMUTABLE_STATE",
      );
    }

    const purchaseIds = Array.from(
      new Set(adjustments.map((a) => a.purchaseId)),
    );
    const [purchasesRows, invoiceItemRows] = await Promise.all([
      tx.db
        .select()
        .from(creditCardPurchases)
        .where(
          and(
            eq(creditCardPurchases.organizationId, tx.organizationId),
            eq(creditCardPurchases.creditCardId, invoice.creditCardId),
            inArray(creditCardPurchases.id, purchaseIds),
          ),
        ),
      tx.db
        .select()
        .from(creditCardInvoiceItems)
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.invoiceId, invoice.id),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
            inArray(creditCardInvoiceItems.purchaseId, purchaseIds),
          ),
        ),
    ]);

    const purchaseMap = new Map(purchasesRows.map((p) => [p.id, p]));

    for (const adj of adjustments) {
      const purchase = purchaseMap.get(adj.purchaseId);
      if (!purchase) {
        throw new ResourceNotFoundError(
          "Compra internacional não encontrada nesta fatura.",
        );
      }

      const existingItemsForPurchase = invoiceItemRows.filter((it) =>
        it.purchaseId === purchase.id
      );
      const baseSum = existingItemsForPurchase
        .filter((it) => it.itemType === "PURCHASE_INSTALLMENT")
        .reduce((acc, it) => acc + it.amountMinor, 0n);

      if (baseSum === 0n) {
        throw new DomainInvariantError(
          `A compra "${purchase.description}" não possui parcela ativa nesta fatura.`,
        );
      }

      // Cancel previous FX_ADJUSTMENT items for this purchase on this invoice so reconciliation is idempotent
      const prevFxIds = existingItemsForPurchase
        .filter((it) => it.itemType === "FX_ADJUSTMENT")
        .map((it) => it.id);
      if (prevFxIds.length > 0) {
        await tx.db
          .update(creditCardInvoiceItems)
          .set({ status: "CANCELLED", updatedAt: new Date() })
          .where(inArray(creditCardInvoiceItems.id, prevFxIds));
      }

      const diffMinor = BigInt(adj.finalCardAmountMinor) - baseSum;
      if (diffMinor !== 0n) {
        await tx.db.insert(creditCardInvoiceItems).values({
          id: generateUuidV7(),
          organizationId: tx.organizationId,
          contextId: invoice.contextId,
          creditCardId: invoice.creditCardId,
          invoiceId: invoice.id,
          purchaseId: purchase.id,
          itemType: "FX_ADJUSTMENT",
          description:
            `Ajuste cambial / encargos internacionais: ${purchase.description}`,
          amountMinor: diffMinor,
          currencyCode: invoice.currencyCode.trim(),
          categoryId: purchase.categoryId,
          subcategoryId: purchase.subcategoryId ?? null,
          occurredDate: today,
          dreEligible: true,
          metadata: {
            finalCardAmountMinor: adj.finalCardAmountMinor,
            estimatedAmountMinor: Number(baseSum),
            notes: adj.notes ?? null,
          },
          status: "ACTIVE",
          createdByUserId: tx.userId,
        });
      }
    }
  }

  private async executePaymentInTx(
    tx: TenantTransaction,
    invoice: typeof creditCardInvoices.$inferSelect,
    card: typeof creditCards.$inferSelect,
    params: {
      accountId: string;
      paymentMethodId?: string | null;
      amountMinor: bigint;
      paymentDate: string;
      paymentKind: CardPaymentKind;
      reserveId?: string;
      notes?: string | null;
    },
  ): Promise<{
    payment: typeof creditCardPayments.$inferSelect;
    ledgerMovement: Awaited<
      ReturnType<LedgerService["createInvoicePaymentMovementInTx"]>
    >;
    reserveMovement:
      | Awaited<
        ReturnType<ReserveService["utilizeForInvoicePaymentInTx"]>
      >["movement"]
      | null;
  }> {
    const paymentId = generateUuidV7();
    const ym = formatReferenceYearMonth(
      invoice.referenceYear,
      invoice.referenceMonth,
    );
    const ledgerMovement = await this.ledgerService
      .createInvoicePaymentMovementInTx(tx, {
        contextId: invoice.contextId,
        accountId: params.accountId,
        paymentMethodId: params.paymentMethodId ?? null,
        creditCardPaymentId: paymentId,
        amountMinor: params.amountMinor,
        currencyCode: invoice.currencyCode.trim(),
        paymentDate: params.paymentDate,
        description: `Pagamento fatura ${card.name} (${ym})`,
      });

    let reserveMovement:
      | Awaited<
        ReturnType<ReserveService["utilizeForInvoicePaymentInTx"]>
      >["movement"]
      | null = null;
    if (params.reserveId) {
      const used = await this.reserveService.utilizeForInvoicePaymentInTx(tx, {
        contextId: invoice.contextId,
        reserveId: params.reserveId,
        creditCardPaymentId: paymentId,
        amountMinor: params.amountMinor,
        currencyCode: invoice.currencyCode.trim(),
        paymentDate: params.paymentDate,
        notes: params.notes ?? `Quitação fatura ${card.name} (${ym})`,
      });
      reserveMovement = used.movement;
    }

    const [createdPayment] = await tx.db
      .insert(creditCardPayments)
      .values({
        id: paymentId,
        organizationId: tx.organizationId,
        contextId: invoice.contextId,
        creditCardId: invoice.creditCardId,
        invoiceId: invoice.id,
        accountId: params.accountId,
        paymentMethodId: ledgerMovement.paymentMethodId ?? null,
        ledgerMovementId: ledgerMovement.id,
        reserveId: params.reserveId ?? null,
        reserveMovementId: reserveMovement?.id ?? null,
        amountMinor: params.amountMinor,
        currencyCode: invoice.currencyCode.trim(),
        paymentDate: params.paymentDate,
        paymentKind: params.paymentKind,
        notes: params.notes ?? null,
        status: "COMPLETED",
        createdByUserId: tx.userId,
      })
      .returning();

    return { payment: createdPayment, ledgerMovement, reserveMovement };
  }

  // =========================================================================
  // Invoice Queries & Lifecycle
  // =========================================================================

  async listInvoices(
    organizationId: string,
    userId: string,
    cardId: string,
    query: ListCardInvoicesQuery,
  ): Promise<CreditCardInvoiceSummaryDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const card = await this.creditRepo.findCardByIdInTx(tx, cardId);
      if (!card) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "credit_card",
          entityId: cardId,
        });
        throw new ResourceNotFoundError("Cartão de crédito não encontrado.");
      }
      await this.authz.requireContextPermission(
        tx,
        card.contextId,
        "card:read",
      );
      const today = await this.getContextTodayInTx(tx, card.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [card.id],
        today,
      );
      let list = invMap.get(card.id) ?? [];
      if (query.fromYearMonth) {
        list = list.filter((i) => i.referenceYearMonth >= query.fromYearMonth!);
      }
      if (query.toYearMonth) {
        list = list.filter((i) => i.referenceYearMonth <= query.toYearMonth!);
      }
      return list;
    });
  }

  async getInvoiceDetail(
    organizationId: string,
    userId: string,
    invoiceId: string,
  ): Promise<CreditCardInvoiceDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const inv = await this.findInvoiceOrAuditAnomaly(tx, invoiceId);
      await this.authz.requireContextPermission(tx, inv.contextId, "card:read");
      const card = (await this.creditRepo.findCardByIdInTx(
        tx,
        inv.creditCardId,
      ))!;
      const today = await this.getContextTodayInTx(tx, inv.contextId);

      const [invMap, itemRows, payRows] = await Promise.all([
        this.creditRepo.loadInvoiceSummariesForCardsInTx(tx, [card.id], today),
        tx.db
          .select()
          .from(creditCardInvoiceItems)
          .where(
            and(
              eq(creditCardInvoiceItems.organizationId, tx.organizationId),
              eq(creditCardInvoiceItems.invoiceId, inv.id),
              eq(creditCardInvoiceItems.status, "ACTIVE"),
            ),
          )
          .orderBy(
            asc(creditCardInvoiceItems.occurredDate),
            asc(creditCardInvoiceItems.createdAt),
          ),
        tx.db
          .select()
          .from(creditCardPayments)
          .where(
            and(
              eq(creditCardPayments.organizationId, tx.organizationId),
              eq(creditCardPayments.invoiceId, inv.id),
            ),
          )
          .orderBy(desc(creditCardPayments.paymentDate)),
      ]);

      const purchaseIds = Array.from(
        new Set(
          itemRows.map((it) => it.purchaseId).filter((id): id is string =>
            Boolean(id)
          ),
        ),
      );
      const purchaseRows = purchaseIds.length > 0
        ? await tx.db
          .select()
          .from(creditCardPurchases)
          .where(
            and(
              eq(creditCardPurchases.organizationId, tx.organizationId),
              inArray(creditCardPurchases.id, purchaseIds),
            ),
          )
        : [];
      const purchaseMap = new Map(purchaseRows.map((p) => [p.id, p]));

      const accountIds = Array.from(new Set(payRows.map((p) => p.accountId)));
      const reserveIds = Array.from(
        new Set(
          payRows.map((p) => p.reserveId).filter((id): id is string =>
            Boolean(id)
          ),
        ),
      );
      const [accRows, resRows] = await Promise.all([
        accountIds.length > 0
          ? tx.db
            .select({ id: financialAccounts.id, name: financialAccounts.name })
            .from(financialAccounts)
            .where(inArray(financialAccounts.id, accountIds))
          : Promise.resolve([]),
        reserveIds.length > 0
          ? tx.db
            .select({ id: financialReserves.id, name: financialReserves.name })
            .from(financialReserves)
            .where(inArray(financialReserves.id, reserveIds))
          : Promise.resolve([]),
      ]);
      const accNameMap = new Map(accRows.map((a) => [a.id, a.name]));
      const resNameMap = new Map(resRows.map((r) => [r.id, r.name]));

      const internationalPurchases:
        CreditCardInvoiceDetailDto["internationalPurchases"] = [];
      for (const p of purchaseRows) {
        if (!p.isInternational) continue;
        const pItems = itemRows.filter((it) => it.purchaseId === p.id);
        const est = pItems
          .filter((it) => it.itemType === "PURCHASE_INSTALLMENT")
          .reduce((acc, it) => acc + it.amountMinor, 0n);
        const fxAdj = pItems
          .filter((it) => it.itemType === "FX_ADJUSTMENT")
          .reduce((acc, it) => acc + it.amountMinor, 0n);
        if (est > 0n) {
          internationalPurchases.push({
            purchaseId: p.id,
            description: p.description,
            purchaseDate: p.purchaseDate,
            originalAmountMinor: Number(p.originalAmountMinor),
            originalCurrencyCode: p.originalCurrencyCode.trim(),
            initialExchangeRate: p.initialExchangeRate,
            estimatedCardAmountMinor: Number(est),
            fxAdjustmentMinor: Number(fxAdj),
            effectiveCardAmountMinor: Number(est + fxAdj),
          });
        }
      }

      const cardInvoices = invMap.get(card.id) ?? [];
      const invoiceSummary = cardInvoices.find((i) => i.id === inv.id)!;
      const pmNames = await loadPaymentMethodNamesByIdsInTx(
        tx,
        payRows.map((p) => p.paymentMethodId),
      );

      return {
        invoice: invoiceSummary,
        card: toCreditCardDto(card, cardInvoices, today),
        items: itemRows.map((it) => {
          const p = it.purchaseId ? purchaseMap.get(it.purchaseId) : undefined;
          const pMeta = p?.isInternational
            ? {
              isInternational: true,
              originalAmountMinor: Number(p.originalAmountMinor),
              originalCurrencyCode: p.originalCurrencyCode.trim(),
              initialExchangeRate: p.initialExchangeRate,
            }
            : undefined;
          return toInvoiceItemDto(it, pMeta);
        }),
        payments: payRows.map((p) =>
          toPaymentDto(p, {
            accountName: accNameMap.get(p.accountId) ?? null,
            reserveName: p.reserveId
              ? (resNameMap.get(p.reserveId) ?? null)
              : null,
            paymentMethodName: p.paymentMethodId
              ? (pmNames.get(p.paymentMethodId) ?? null)
              : null,
          })
        ),
        internationalPurchases,
      };
    });
  }

  async closeInvoice(
    organizationId: string,
    userId: string,
    invoiceId: string,
    input: CloseInvoiceRequest,
  ): Promise<{ body: CloseInvoiceResponse; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const inv = await this.findInvoiceOrAuditAnomaly(tx, invoiceId, true);
      await this.authz.requireContextPermission(
        tx,
        inv.contextId,
        "card:manage",
      );

      if (inv.status !== "OPEN") {
        throw new DomainInvariantError(
          "Apenas faturas em aberto podem ser fechadas.",
          "INVOICE_IMMUTABLE_STATE",
        );
      }

      const card = (await this.creditRepo.findCardByIdInTx(
        tx,
        inv.creditCardId,
        true,
      ))!;
      const today = await this.getContextTodayInTx(tx, inv.contextId);

      if (input.fxAdjustments && input.fxAdjustments.length > 0) {
        await this.applyFxAdjustmentsInTx(tx, inv, input.fxAdjustments, today);
      }

      const invMapBefore = await this.creditRepo
        .loadInvoiceSummariesForCardsInTx(
          tx,
          [card.id],
          today,
        );
      const summaryBefore = (invMapBefore.get(card.id) ?? []).find((i) =>
        i.id === inv.id
      )!;
      const creditBalance = BigInt(summaryBefore.creditBalanceMinor);
      const remaining = BigInt(summaryBefore.remainingAmountMinor);

      const nextPeriod = addCalendarMonths(
        inv.referenceYear,
        inv.referenceMonth,
        1,
      );
      const nextInv = await this.creditRepo.ensureInvoiceInTx(
        tx,
        card,
        nextPeriod.referenceYear,
        nextPeriod.referenceMonth,
      );

      if (creditBalance > 0n) {
        await tx.db.insert(creditCardInvoiceItems).values([
          {
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            contextId: inv.contextId,
            creditCardId: card.id,
            invoiceId: inv.id,
            itemType: "CREDIT_CARRYOVER_TRANSFER",
            description: "Saldo credor transferido para a próxima fatura",
            amountMinor: creditBalance,
            currencyCode: inv.currencyCode.trim(),
            occurredDate: today,
            dreEligible: false,
            metadata: { targetInvoiceId: nextInv.id },
            status: "ACTIVE",
            createdByUserId: tx.userId,
          },
          {
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            contextId: inv.contextId,
            creditCardId: card.id,
            invoiceId: nextInv.id,
            itemType: "CREDIT_CARRYOVER",
            description: `Saldo credor da fatura ${
              formatReferenceYearMonth(inv.referenceYear, inv.referenceMonth)
            }`,
            amountMinor: -creditBalance,
            currencyCode: inv.currencyCode.trim(),
            occurredDate: today,
            dreEligible: false,
            metadata: { sourceInvoiceId: inv.id },
            status: "ACTIVE",
            createdByUserId: tx.userId,
          },
        ]);
      }

      const finalStatus = creditBalance > 0n || remaining === 0n
        ? "PAID"
        : "CLOSED";

      await tx.db
        .update(creditCardInvoices)
        .set({
          status: finalStatus,
          closedAt: new Date(),
          ...(finalStatus === "PAID" ? { paidAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(creditCardInvoices.id, inv.id));

      const invMapAfter = await this.creditRepo
        .loadInvoiceSummariesForCardsInTx(
          tx,
          [card.id],
          today,
        );
      const allInvoices = invMapAfter.get(card.id) ?? [];
      const closedSummary = allInvoices.find((i) => i.id === inv.id)!;
      const nextSummary = allInvoices.find((i) => i.id === nextInv.id)!;
      const cardDto = toCreditCardDto(card, allInvoices, today);

      await this.audit.log(tx, {
        contextId: inv.contextId,
        action: "CREDIT_CARD_INVOICE_CLOSED",
        entityType: "credit_card_invoice",
        entityId: inv.id,
        afterState: {
          status: finalStatus,
          totalAmountMinor: closedSummary.totalAmountMinor,
          carriedCreditMinor: Number(creditBalance),
        },
      });

      const limitWarn = buildLimitExceededWarning(cardDto);
      return {
        body: {
          closedInvoice: closedSummary,
          nextInvoice: nextSummary,
          carriedCreditMinor: Number(creditBalance),
          card: cardDto,
        },
        warnings: limitWarn ? [limitWarn] : [],
      };
    });
  }

  /**
   * 1-click reopen of a CLOSED invoice with zero payments and zero rollover
   * to keep retroactive purchase registration flexible (Diretriz PO, ADR-016).
   */
  async reopenInvoice(
    organizationId: string,
    userId: string,
    invoiceId: string,
    input: ReopenInvoiceRequest,
  ): Promise<CreditCardInvoiceSummaryDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const inv = await this.findInvoiceOrAuditAnomaly(tx, invoiceId, true);
      await this.authz.requireContextPermission(
        tx,
        inv.contextId,
        "card:manage",
      );

      if (inv.status !== "CLOSED") {
        throw new DomainInvariantError(
          "Apenas faturas fechadas sem pagamento ou rolagem podem ser reabertas.",
          "INVOICE_CANNOT_REOPEN",
        );
      }

      const [completedPayments, carryoverItems] = await Promise.all([
        tx.db
          .select({ id: creditCardPayments.id })
          .from(creditCardPayments)
          .where(
            and(
              eq(creditCardPayments.organizationId, tx.organizationId),
              eq(creditCardPayments.invoiceId, inv.id),
              eq(creditCardPayments.status, "COMPLETED"),
            ),
          )
          .limit(1),
        tx.db
          .select({ id: creditCardInvoiceItems.id })
          .from(creditCardInvoiceItems)
          .where(
            and(
              eq(creditCardInvoiceItems.organizationId, tx.organizationId),
              eq(creditCardInvoiceItems.invoiceId, inv.id),
              eq(
                creditCardInvoiceItems.itemType,
                "CREDIT_CARRYOVER_TRANSFER",
              ),
              eq(creditCardInvoiceItems.status, "ACTIVE"),
            ),
          )
          .limit(1),
      ]);

      if (
        completedPayments.length > 0 ||
        inv.rolledToInvoiceId !== null ||
        carryoverItems.length > 0
      ) {
        throw new DomainInvariantError(
          "Esta fatura já possui pagamentos ou rolagem registrados e não pode ser reaberta diretamente.",
          "INVOICE_CANNOT_REOPEN",
        );
      }

      await tx.db
        .update(creditCardInvoices)
        .set({
          status: "OPEN",
          closedAt: null,
          paidAt: null,
          updatedAt: new Date(),
        })
        .where(eq(creditCardInvoices.id, inv.id));

      await this.audit.log(tx, {
        contextId: inv.contextId,
        action: "CREDIT_CARD_INVOICE_REOPENED",
        entityType: "credit_card_invoice",
        entityId: inv.id,
        afterState: { status: "OPEN", reason: input.reason ?? null },
      });

      const today = await this.getContextTodayInTx(tx, inv.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [inv.creditCardId],
        today,
      );
      return (invMap.get(inv.creditCardId) ?? []).find((i) => i.id === inv.id)!;
    });
  }

  async reconcileFx(
    organizationId: string,
    userId: string,
    invoiceId: string,
    input: FxReconciliationRequest,
  ): Promise<{
    detail: CreditCardInvoiceDetailDto;
    warnings: FinancialWarning[];
  }> {
    const warnings: FinancialWarning[] = [];
    const detail = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        const inv = await this.findInvoiceOrAuditAnomaly(tx, invoiceId, true);
        try {
          await this.authz.requireContextPermission(
            tx,
            inv.contextId,
            "card:manage",
          );
        } catch {
          await this.authz.requireContextPermission(
            tx,
            inv.contextId,
            "card:pay_invoice",
          );
        }
        const today = await this.getContextTodayInTx(tx, inv.contextId);
        await this.applyFxAdjustmentsInTx(tx, inv, input.items, today);

        await this.audit.log(tx, {
          contextId: inv.contextId,
          action: "CREDIT_CARD_FX_RECONCILED",
          entityType: "credit_card_invoice",
          entityId: inv.id,
          afterState: { itemsCount: input.items.length },
        });
        return inv.id;
      },
    );

    const fullDetail = await this.getInvoiceDetail(
      organizationId,
      userId,
      detail,
    );
    const limitWarn = buildLimitExceededWarning(fullDetail.card);
    if (limitWarn) warnings.push(limitWarn);
    return { detail: fullDetail, warnings };
  }

  async createInvoiceCredit(
    organizationId: string,
    userId: string,
    invoiceId: string,
    input: CreateInvoiceCreditRequest,
  ): Promise<{
    item: CreditCardInvoiceItemDto;
    invoice: CreditCardInvoiceSummaryDto;
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const inv = await this.findInvoiceOrAuditAnomaly(tx, invoiceId, true);
      await this.authz.requireContextPermission(
        tx,
        inv.contextId,
        "card:manage",
      );

      if (inv.status !== "OPEN") {
        throw new DomainInvariantError(
          "Créditos e reembolsos avulsos devem ser lançados em uma fatura em aberto.",
          "INVOICE_IMMUTABLE_STATE",
        );
      }

      const catRows = await tx.db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.id, input.categoryId),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, inv.contextId),
          ),
        )
        .limit(1);
      if (!catRows[0]) {
        throw new ResourceNotFoundError(
          "Categoria não encontrada neste contexto financeiro.",
        );
      }

      const [inserted] = await tx.db
        .insert(creditCardInvoiceItems)
        .values({
          id: generateUuidV7(),
          organizationId: tx.organizationId,
          contextId: inv.contextId,
          creditCardId: inv.creditCardId,
          invoiceId: inv.id,
          itemType: "REFUND",
          description: input.description.trim(),
          amountMinor: -BigInt(input.amountMinor),
          currencyCode: inv.currencyCode.trim(),
          categoryId: input.categoryId,
          occurredDate: input.occurredDate,
          dreEligible: true,
          metadata: { notes: input.notes ?? null },
          status: "ACTIVE",
          createdByUserId: tx.userId,
        })
        .returning();

      await this.audit.log(tx, {
        contextId: inv.contextId,
        action: "CREDIT_CARD_INVOICE_CREDIT_CREATED",
        entityType: "credit_card_invoice_item",
        entityId: inserted.id,
        afterState: {
          invoiceId: inv.id,
          amountMinor: Number(inserted.amountMinor),
        },
      });

      const today = await this.getContextTodayInTx(tx, inv.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [inv.creditCardId],
        today,
      );
      const updatedInv = (invMap.get(inv.creditCardId) ?? []).find((i) =>
        i.id === inv.id
      )!;

      return {
        item: toInvoiceItemDto(inserted),
        invoice: updatedInv,
      };
    });
  }

  // =========================================================================
  // Pay Invoice (Integral / Partial / Advance + Optional Reserve PD-06)
  // =========================================================================

  async payInvoice(
    organizationId: string,
    userId: string,
    invoiceId: string,
    input: PayInvoiceRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: PayInvoiceResponse;
    warnings: FinancialWarning[];
  }> {
    let warnings: FinancialWarning[] = [];
    const result = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        let contextIdForWarning: string | null = null;
        const res = await executeIdempotent(
          tx,
          {
            idempotencyKey,
            method: "POST",
            path: `/api/v1/credit-card-invoices/${invoiceId}/pay`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            const inv = await this.findInvoiceOrAuditAnomaly(
              tx,
              invoiceId,
              true,
            );
            await this.authz.requireContextPermission(
              tx,
              inv.contextId,
              "card:pay_invoice",
            );
            contextIdForWarning = inv.contextId;

            if (inv.status === "PAID") {
              throw new DomainInvariantError(
                "Esta fatura já está integralmente paga.",
                "INVOICE_IMMUTABLE_STATE",
              );
            }
            if (inv.status === "ROLLED_OVER") {
              throw new DomainInvariantError(
                "Esta fatura já teve o saldo rolado para a fatura seguinte.",
                "INVOICE_ALREADY_ROLLED_OVER",
              );
            }

            const card = (await this.creditRepo.findCardByIdInTx(
              tx,
              inv.creditCardId,
              true,
            ))!;
            const today = await this.getContextTodayInTx(tx, inv.contextId);
            const invMapBefore = await this.creditRepo
              .loadInvoiceSummariesForCardsInTx(tx, [card.id], today);
            const beforeSummary = (invMapBefore.get(card.id) ?? []).find((i) =>
              i.id === inv.id
            )!;
            const remaining = BigInt(beforeSummary.remainingAmountMinor);

            if (remaining <= 0n) {
              throw new DomainInvariantError(
                "Esta fatura não possui saldo pendente a pagar.",
                "INVOICE_IMMUTABLE_STATE",
              );
            }

            const payAmount = BigInt(input.amountMinor);
            if (payAmount > remaining) {
              throw new DomainInvariantError(
                `O valor informado excede o saldo pendente da fatura (${
                  Money.fromMinor(remaining, inv.currencyCode.trim()).format(
                    "pt-BR",
                  )
                }).`,
                "INVOICE_PAYMENT_EXCEEDS_DUE",
              );
            }

            const paymentKind: CardPaymentKind = inv.status === "OPEN"
              ? "ADVANCE"
              : payAmount === remaining
              ? "FULL"
              : "PARTIAL";

            const exec = await this.executePaymentInTx(tx, inv, card, {
              accountId: input.accountId,
              paymentMethodId: input.paymentMethodId ?? null,
              amountMinor: payAmount,
              paymentDate: input.paymentDate,
              paymentKind,
              reserveId: input.reserveId,
              notes: input.notes ?? null,
            });

            if (inv.status !== "OPEN") {
              const nextStatus = payAmount === remaining
                ? "PAID"
                : "PARTIALLY_PAID";
              await tx.db
                .update(creditCardInvoices)
                .set({
                  status: nextStatus,
                  ...(nextStatus === "PAID" ? { paidAt: new Date() } : {}),
                  updatedAt: new Date(),
                })
                .where(eq(creditCardInvoices.id, inv.id));
            }

            const invMapAfter = await this.creditRepo
              .loadInvoiceSummariesForCardsInTx(tx, [card.id], today);
            const allInvoices = invMapAfter.get(card.id) ?? [];
            const afterSummary = allInvoices.find((i) => i.id === inv.id)!;
            const cardDto = toCreditCardDto(card, allInvoices, today);

            await this.audit.log(tx, {
              contextId: inv.contextId,
              action: "CREDIT_CARD_INVOICE_PAID",
              entityType: "credit_card_payment",
              entityId: exec.payment.id,
              afterState: {
                invoiceId: inv.id,
                amountMinor: Number(payAmount),
                paymentKind,
                reserveId: input.reserveId ?? null,
                newInvoiceStatus: afterSummary.status,
              },
            });

            return {
              invoice: afterSummary,
              payment: toPaymentDto(exec.payment),
              ledgerMovement: exec.ledgerMovement,
              reserveMovement: exec.reserveMovement,
              card: cardDto,
            };
          },
        );

        const targetCtx = contextIdForWarning ?? res.body.invoice.contextId;
        if (this.uncoveredEvaluator) {
          warnings = await this.uncoveredEvaluator.evaluateContextInTx(
            tx,
            targetCtx,
          );
        }
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  // =========================================================================
  // Partial Rollover Preview & Confirm (RF-050, PD-03 Option A)
  // =========================================================================

  async rolloverPreview(
    organizationId: string,
    userId: string,
    invoiceId: string,
    input: RolloverPreviewRequest,
  ): Promise<RolloverPreviewDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const inv = await this.findInvoiceOrAuditAnomaly(tx, invoiceId);
      await this.authz.requireContextPermission(
        tx,
        inv.contextId,
        "card:pay_invoice",
      );

      if (inv.status === "PAID") {
        throw new DomainInvariantError(
          "Esta fatura já está paga e não possui saldo para rolagem.",
          "INVOICE_IMMUTABLE_STATE",
        );
      }
      if (inv.status === "ROLLED_OVER") {
        throw new DomainInvariantError(
          "Esta fatura já foi rolada anteriormente.",
          "INVOICE_ALREADY_ROLLED_OVER",
        );
      }

      const card = (await this.creditRepo.findCardByIdInTx(
        tx,
        inv.creditCardId,
      ))!;
      const today = await this.getContextTodayInTx(tx, inv.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [card.id],
        today,
      );
      const summary = (invMap.get(card.id) ?? []).find((i) => i.id === inv.id)!;
      const remainingBefore = BigInt(summary.remainingAmountMinor);
      const paidNow = BigInt(input.paidAmountMinor ?? 0);

      if (paidNow >= remainingBefore) {
        throw new DomainInvariantError(
          "O valor informado quita integralmente a fatura; não há saldo restante para rolagem.",
          "INVOICE_PAYMENT_EXCEEDS_DUE",
        );
      }

      const rolledPrincipalMinor = remainingBefore - paidNow;
      const nextPeriod = addCalendarMonths(
        inv.referenceYear,
        inv.referenceMonth,
        1,
      );
      const nextExisting = await this.creditRepo.findInvoiceByPeriodInTx(
        tx,
        card.id,
        nextPeriod.referenceYear,
        nextPeriod.referenceMonth,
      );

      let nextDueDate: CivilDate;
      if (nextExisting) {
        nextDueDate = CivilDate.parse(nextExisting.dueDate);
      } else {
        const nextDates = await this.creditRepo.ensureInvoiceInTx(
          tx,
          card,
          nextPeriod.referenceYear,
          nextPeriod.referenceMonth,
        );
        nextDueDate = CivilDate.parse(nextDates.dueDate);
      }

      const charges = computeSuggestedRolloverCharges({
        rolledPrincipalMinor,
        currentDueDate: CivilDate.parse(inv.dueDate),
        nextDueDate,
        monthlyInterestRate: card.defaultMonthlyInterestRate,
        fineRate: card.defaultFineRate,
        iofDailyRate: card.defaultIofDailyRate,
        iofAdditionalRate: card.defaultIofAdditionalRate,
      });

      return {
        currentInvoiceId: inv.id,
        nextInvoiceId: nextExisting?.id ?? null,
        nextDueDate: nextDueDate.toString(),
        remainingBeforePaymentMinor: Number(remainingBefore),
        paidAmountMinor: Number(paidNow),
        rolledPrincipalMinor: Number(rolledPrincipalMinor),
        daysBetweenDueDates: charges.daysBetweenDueDates,
        suggestedFineMinor: Number(charges.fineMinor),
        suggestedInterestMinor: Number(charges.interestMinor),
        suggestedIofAdditionalMinor: Number(charges.iofAdditionalMinor),
        suggestedIofDailyMinor: Number(charges.iofDailyMinor),
        suggestedTotalChargesMinor: Number(charges.totalChargesMinor),
        suggestedNextInvoiceAdditionMinor: Number(
          rolledPrincipalMinor + charges.totalChargesMinor,
        ),
      };
    });
  }

  async confirmRollover(
    organizationId: string,
    userId: string,
    invoiceId: string,
    input: ConfirmRolloverRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: ConfirmRolloverResponse;
    warnings: FinancialWarning[];
  }> {
    const warnings: FinancialWarning[] = [];
    const result = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        let contextIdForWarning: string | null = null;
        const res = await executeIdempotent(
          tx,
          {
            idempotencyKey,
            method: "POST",
            path: `/api/v1/credit-card-invoices/${invoiceId}/rollover`,
            payload: input,
            successStatus: 200,
          },
          async () => {
            const inv = await this.findInvoiceOrAuditAnomaly(
              tx,
              invoiceId,
              true,
            );
            await this.authz.requireContextPermission(
              tx,
              inv.contextId,
              "card:pay_invoice",
            );
            contextIdForWarning = inv.contextId;

            if (inv.status === "PAID") {
              throw new DomainInvariantError(
                "Esta fatura já está integralmente paga e não pode ser rolada.",
                "INVOICE_IMMUTABLE_STATE",
              );
            }
            if (inv.status === "ROLLED_OVER") {
              throw new DomainInvariantError(
                "Esta fatura já foi rolada para o ciclo seguinte.",
                "INVOICE_ALREADY_ROLLED_OVER",
              );
            }

            const card = (await this.creditRepo.findCardByIdInTx(
              tx,
              inv.creditCardId,
              true,
            ))!;
            const today = await this.getContextTodayInTx(tx, inv.contextId);
            const invMapBefore = await this.creditRepo
              .loadInvoiceSummariesForCardsInTx(tx, [card.id], today);
            const beforeSummary = (invMapBefore.get(card.id) ?? []).find((i) =>
              i.id === inv.id
            )!;
            const remainingBefore = BigInt(beforeSummary.remainingAmountMinor);

            if (remainingBefore <= 0n) {
              throw new DomainInvariantError(
                "Esta fatura não possui saldo pendente para rolagem.",
                "INVOICE_IMMUTABLE_STATE",
              );
            }

            const paidNow = BigInt(input.paidAmountMinor);
            if (paidNow >= remainingBefore) {
              throw new DomainInvariantError(
                "O pagamento informado quita integralmente a fatura. Utilize o pagamento integral em vez da rolagem.",
                "INVOICE_PAYMENT_EXCEEDS_DUE",
              );
            }

            let paymentDto: CreditCardPaymentDto | null = null;
            if (paidNow > 0n) {
              if (!input.accountId) {
                throw new DomainInvariantError(
                  "Informe a conta bancária de débito para o pagamento parcial.",
                );
              }
              const exec = await this.executePaymentInTx(tx, inv, card, {
                accountId: input.accountId,
                paymentMethodId: input.paymentMethodId ?? null,
                amountMinor: paidNow,
                paymentDate: input.paymentDate,
                paymentKind: "PARTIAL",
                reserveId: input.reserveId,
                notes: input.notes ?? null,
              });
              paymentDto = toPaymentDto(exec.payment);
            }

            const rolledPrincipalMinor = remainingBefore - paidNow;
            const nextPeriod = addCalendarMonths(
              inv.referenceYear,
              inv.referenceMonth,
              1,
            );
            const nextInv = await this.creditRepo.ensureInvoiceInTx(
              tx,
              card,
              nextPeriod.referenceYear,
              nextPeriod.referenceMonth,
            );

            if (nextInv.status !== "OPEN") {
              throw new DomainInvariantError(
                `A fatura seguinte (${
                  formatReferenceYearMonth(
                    nextInv.referenceYear,
                    nextInv.referenceMonth,
                  )
                }) não está aberta para receber o saldo rolado.`,
                "INVOICE_IMMUTABLE_STATE",
              );
            }

            const ymCurrent = formatReferenceYearMonth(
              inv.referenceYear,
              inv.referenceMonth,
            );
            const [principalItem] = await tx.db
              .insert(creditCardInvoiceItems)
              .values({
                id: generateUuidV7(),
                organizationId: tx.organizationId,
                contextId: inv.contextId,
                creditCardId: card.id,
                invoiceId: nextInv.id,
                itemType: "ROLLOVER_PRINCIPAL",
                description:
                  `Principal rolado da fatura anterior (${ymCurrent})`,
                amountMinor: rolledPrincipalMinor,
                currencyCode: inv.currencyCode.trim(),
                occurredDate: input.paymentDate,
                dreEligible: false,
                metadata: {
                  sourceInvoiceId: inv.id,
                  paidAmountMinor: Number(paidNow),
                },
                status: "ACTIVE",
                createdByUserId: tx.userId,
              })
              .returning();

            const fineMinor = BigInt(input.fineMinor);
            const interestMinor = BigInt(input.interestMinor);
            const iofAdditionalMinor = BigInt(input.iofAdditionalMinor);
            const iofDailyMinor = BigInt(input.iofDailyMinor);
            const totalChargesMinor = fineMinor +
              interestMinor +
              iofAdditionalMinor +
              iofDailyMinor;

            let chargesItemRow:
              | typeof creditCardInvoiceItems.$inferSelect
              | null = null;
            if (totalChargesMinor > 0n) {
              const chargesCatId = await this.findChargesCategoryIdInTx(
                tx,
                inv.contextId,
              );
              const [insertedCharges] = await tx.db
                .insert(creditCardInvoiceItems)
                .values({
                  id: generateUuidV7(),
                  organizationId: tx.organizationId,
                  contextId: inv.contextId,
                  creditCardId: card.id,
                  invoiceId: nextInv.id,
                  itemType: "ROLLOVER_CHARGE",
                  description:
                    `Encargos de rolagem da fatura ${ymCurrent} (juros, multa e IOF)`,
                  amountMinor: totalChargesMinor,
                  currencyCode: inv.currencyCode.trim(),
                  categoryId: chargesCatId,
                  occurredDate: input.paymentDate,
                  dreEligible: true,
                  metadata: {
                    sourceInvoiceId: inv.id,
                    fineMinor: Number(fineMinor),
                    interestMinor: Number(interestMinor),
                    iofAdditionalMinor: Number(iofAdditionalMinor),
                    iofDailyMinor: Number(iofDailyMinor),
                  },
                  status: "ACTIVE",
                  createdByUserId: tx.userId,
                })
                .returning();
              chargesItemRow = insertedCharges;
            }

            await Promise.all([
              tx.db
                .update(creditCardInvoices)
                .set({
                  status: "ROLLED_OVER",
                  closedAt: inv.closedAt ?? new Date(),
                  rolledToInvoiceId: nextInv.id,
                  updatedAt: new Date(),
                })
                .where(eq(creditCardInvoices.id, inv.id)),
              tx.db
                .update(creditCardInvoices)
                .set({
                  rolledFromInvoiceId: inv.id,
                  updatedAt: new Date(),
                })
                .where(eq(creditCardInvoices.id, nextInv.id)),
            ]);

            const invMapAfter = await this.creditRepo
              .loadInvoiceSummariesForCardsInTx(tx, [card.id], today);
            const allInvoices = invMapAfter.get(card.id) ?? [];
            const rolledSummary = allInvoices.find((i) => i.id === inv.id)!;
            const nextSummary = allInvoices.find((i) => i.id === nextInv.id)!;
            const cardDto = toCreditCardDto(card, allInvoices, today);

            await this.audit.log(tx, {
              contextId: inv.contextId,
              action: "CREDIT_CARD_INVOICE_ROLLED_OVER",
              entityType: "credit_card_invoice",
              entityId: inv.id,
              afterState: {
                rolledPrincipalMinor: Number(rolledPrincipalMinor),
                totalChargesMinor: Number(totalChargesMinor),
                paidAmountMinor: Number(paidNow),
                nextInvoiceId: nextInv.id,
              },
            });

            return {
              rolledInvoice: rolledSummary,
              nextInvoice: nextSummary,
              payment: paymentDto,
              principalItem: toInvoiceItemDto(principalItem),
              chargesItem: chargesItemRow
                ? toInvoiceItemDto(chargesItemRow)
                : null,
              card: cardDto,
            };
          },
        );

        const targetCtx = contextIdForWarning ??
          res.body.rolledInvoice.contextId;
        if (this.uncoveredEvaluator) {
          warnings.push(
            ...(await this.uncoveredEvaluator.evaluateContextInTx(
              tx,
              targetCtx,
            )),
          );
        }
        const limitWarn = buildLimitExceededWarning(res.body.card);
        if (limitWarn) warnings.push(limitWarn);
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async reversePayment(
    organizationId: string,
    userId: string,
    paymentId: string,
    reason: string,
  ): Promise<{
    body: ReverseCardPaymentResponse;
    warnings: FinancialWarning[];
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const payment = await this.creditRepo.findPaymentByIdInTx(
        tx,
        paymentId,
        true,
      );
      if (!payment) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "credit_card_payment",
          entityId: paymentId,
        });
        throw new ResourceNotFoundError("Pagamento de fatura não encontrado.");
      }

      await this.authz.requireContextPermission(
        tx,
        payment.contextId,
        "card:pay_invoice",
      );

      if (payment.status === "REVERSED") {
        throw new DomainInvariantError(
          "Este pagamento de fatura já foi estornado.",
        );
      }

      const inv = await this.findInvoiceOrAuditAnomaly(
        tx,
        payment.invoiceId,
        true,
      );
      if (inv.status === "ROLLED_OVER") {
        throw new DomainInvariantError(
          "Não é possível estornar um pagamento de uma fatura que já teve seu saldo rolado para a fatura seguinte.",
          "INVOICE_ALREADY_ROLLED_OVER",
        );
      }

      const card = (await this.creditRepo.findCardByIdInTx(
        tx,
        payment.creditCardId,
        true,
      ))!;
      const today = await this.getContextTodayInTx(tx, payment.contextId);

      await this.ledgerService.reverseInvoicePaymentMovementInTx(
        tx,
        payment.ledgerMovementId,
        reason,
        today,
      );

      if (payment.reserveMovementId) {
        await this.reserveService.reverseLinkedInvoicePaymentInTx(
          tx,
          payment.reserveMovementId,
          reason,
          today,
        );
      }

      const [updatedPayment] = await tx.db
        .update(creditCardPayments)
        .set({
          status: "REVERSED",
          reversedAt: new Date(),
          reversedByUserId: tx.userId,
          reversalReason: reason,
        })
        .where(eq(creditCardPayments.id, payment.id))
        .returning();

      // Recompute invoice status after reversing payment
      const invMapAfter = await this.creditRepo
        .loadInvoiceSummariesForCardsInTx(
          tx,
          [card.id],
          today,
        );
      const summaryAfter = (invMapAfter.get(card.id) ?? []).find((i) =>
        i.id === inv.id
      )!;

      if (inv.status !== "OPEN") {
        const nextStatus = summaryAfter.paidAmountMinor > 0
          ? "PARTIALLY_PAID"
          : "CLOSED";
        await tx.db
          .update(creditCardInvoices)
          .set({
            status: nextStatus,
            paidAt: null,
            updatedAt: new Date(),
          })
          .where(eq(creditCardInvoices.id, inv.id));
      }

      const finalInvMap = await this.creditRepo
        .loadInvoiceSummariesForCardsInTx(
          tx,
          [card.id],
          today,
        );
      const allInvoices = finalInvMap.get(card.id) ?? [];
      const finalSummary = allInvoices.find((i) => i.id === inv.id)!;
      const cardDto = toCreditCardDto(card, allInvoices, today);

      await this.audit.log(tx, {
        contextId: payment.contextId,
        action: "CREDIT_CARD_PAYMENT_REVERSED",
        entityType: "credit_card_payment",
        entityId: payment.id,
        afterState: {
          invoiceId: inv.id,
          amountMinor: Number(payment.amountMinor),
          reason,
          invoiceStatus: finalSummary.status,
        },
      });

      const warnings: FinancialWarning[] = [];
      if (this.uncoveredEvaluator) {
        warnings.push(
          ...(await this.uncoveredEvaluator.evaluateContextInTx(
            tx,
            payment.contextId,
          )),
        );
      }
      const limitWarn = buildLimitExceededWarning(cardDto);
      if (limitWarn) warnings.push(limitWarn);

      return {
        body: {
          invoice: finalSummary,
          payment: toPaymentDto(updatedPayment),
          card: cardDto,
        },
        warnings,
      };
    });
  }
}
