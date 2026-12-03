import type {
  CreditCardInvoiceSummaryDto,
  InvoiceStatus,
} from "@finance/contracts";
import { CivilDate, daysInMonth } from "@finance/money";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import type {
  CommittedCardInvoiceRef,
  CreditCardCommittedPort,
  CreditCardProjectionItemRef,
  CreditCardProjectionPort,
} from "../application/credit-ports.ts";
import {
  formatReferenceYearMonth,
  resolveInvoiceCycleDates,
} from "../domain/invoice-cycle-resolver.ts";
import { computeInvoiceTotals } from "../domain/invoice-totals.ts";
import {
  creditCardInvoiceItems,
  creditCardInvoices,
  creditCardPayments,
  creditCardPurchases,
  creditCards,
} from "./schema.ts";

export class CreditRepository
  implements CreditCardCommittedPort, CreditCardProjectionPort {
  async findCardByIdInTx(
    tx: TenantTransaction,
    cardId: string,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(creditCards)
      .where(
        and(
          eq(creditCards.id, cardId),
          eq(creditCards.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    return rows[0] ?? null;
  }

  async findPurchaseByIdInTx(
    tx: TenantTransaction,
    purchaseId: string,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(creditCardPurchases)
      .where(
        and(
          eq(creditCardPurchases.id, purchaseId),
          eq(creditCardPurchases.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    return rows[0] ?? null;
  }

  async findInvoiceByIdInTx(
    tx: TenantTransaction,
    invoiceId: string,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(creditCardInvoices)
      .where(
        and(
          eq(creditCardInvoices.id, invoiceId),
          eq(creditCardInvoices.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    return rows[0] ?? null;
  }

  async findPaymentByIdInTx(
    tx: TenantTransaction,
    paymentId: string,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(creditCardPayments)
      .where(
        and(
          eq(creditCardPayments.id, paymentId),
          eq(creditCardPayments.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    return rows[0] ?? null;
  }

  async findInvoiceByPeriodInTx(
    tx: TenantTransaction,
    cardId: string,
    referenceYear: number,
    referenceMonth: number,
  ) {
    const rows = await tx.db
      .select()
      .from(creditCardInvoices)
      .where(
        and(
          eq(creditCardInvoices.organizationId, tx.organizationId),
          eq(creditCardInvoices.creditCardId, cardId),
          eq(creditCardInvoices.referenceYear, referenceYear),
          eq(creditCardInvoices.referenceMonth, referenceMonth),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async ensureInvoiceInTx(
    tx: TenantTransaction,
    card: typeof creditCards.$inferSelect,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<typeof creditCardInvoices.$inferSelect> {
    const existing = await this.findInvoiceByPeriodInTx(
      tx,
      card.id,
      referenceYear,
      referenceMonth,
    );
    if (existing) return existing;

    const dates = resolveInvoiceCycleDates(
      card.closingDay,
      card.dueDay,
      referenceYear,
      referenceMonth,
    );

    await tx.db
      .insert(creditCardInvoices)
      .values({
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: card.contextId,
        creditCardId: card.id,
        referenceYear,
        referenceMonth,
        closingDate: dates.closingDate.toString(),
        dueDate: dates.dueDate.toString(),
        currencyCode: card.currencyCode.trim(),
        status: "OPEN",
      })
      .onConflictDoNothing({
        target: [
          creditCardInvoices.creditCardId,
          creditCardInvoices.referenceYear,
          creditCardInvoices.referenceMonth,
        ],
      });

    const loaded = await this.findInvoiceByPeriodInTx(
      tx,
      card.id,
      referenceYear,
      referenceMonth,
    );
    return loaded!;
  }

  async ensureInvoicesBatchInTx(
    tx: TenantTransaction,
    card: typeof creditCards.$inferSelect,
    periods: ReadonlyArray<{ referenceYear: number; referenceMonth: number }>,
  ): Promise<Map<string, typeof creditCardInvoices.$inferSelect>> {
    if (periods.length === 0) return new Map();

    const uniqueMap = new Map<
      string,
      { referenceYear: number; referenceMonth: number }
    >();
    for (const p of periods) {
      uniqueMap.set(
        formatReferenceYearMonth(p.referenceYear, p.referenceMonth),
        p,
      );
    }

    const toInsert = Array.from(uniqueMap.values()).map((p) => {
      const dates = resolveInvoiceCycleDates(
        card.closingDay,
        card.dueDay,
        p.referenceYear,
        p.referenceMonth,
      );
      return {
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: card.contextId,
        creditCardId: card.id,
        referenceYear: p.referenceYear,
        referenceMonth: p.referenceMonth,
        closingDate: dates.closingDate.toString(),
        dueDate: dates.dueDate.toString(),
        currencyCode: card.currencyCode.trim(),
        status: "OPEN",
      };
    });

    await tx.db
      .insert(creditCardInvoices)
      .values(toInsert)
      .onConflictDoNothing({
        target: [
          creditCardInvoices.creditCardId,
          creditCardInvoices.referenceYear,
          creditCardInvoices.referenceMonth,
        ],
      });

    const years = Array.from(
      new Set(Array.from(uniqueMap.values()).map((p) => p.referenceYear)),
    );
    const loadedRows = await tx.db
      .select()
      .from(creditCardInvoices)
      .where(
        and(
          eq(creditCardInvoices.organizationId, tx.organizationId),
          eq(creditCardInvoices.creditCardId, card.id),
          inArray(creditCardInvoices.referenceYear, years),
        ),
      );

    const result = new Map<string, typeof creditCardInvoices.$inferSelect>();
    for (const row of loadedRows) {
      const ym = formatReferenceYearMonth(
        row.referenceYear,
        row.referenceMonth,
      );
      if (uniqueMap.has(ym)) {
        result.set(ym, row);
      }
    }
    return result;
  }

  async loadInvoiceSummariesForCardsInTx(
    tx: TenantTransaction,
    cardIds: readonly string[],
    today: string,
  ): Promise<Map<string, CreditCardInvoiceSummaryDto[]>> {
    const result = new Map<string, CreditCardInvoiceSummaryDto[]>();
    if (cardIds.length === 0) return result;
    for (const id of cardIds) {
      result.set(id, []);
    }

    const [invRows, itemRows, payRows] = await Promise.all([
      tx.db
        .select()
        .from(creditCardInvoices)
        .where(
          and(
            eq(creditCardInvoices.organizationId, tx.organizationId),
            inArray(creditCardInvoices.creditCardId, [...cardIds]),
          ),
        )
        .orderBy(
          asc(creditCardInvoices.referenceYear),
          asc(creditCardInvoices.referenceMonth),
        ),
      tx.db
        .select({
          invoiceId: creditCardInvoiceItems.invoiceId,
          amountMinor: creditCardInvoiceItems.amountMinor,
        })
        .from(creditCardInvoiceItems)
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            inArray(creditCardInvoiceItems.creditCardId, [...cardIds]),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
          ),
        ),
      tx.db
        .select({
          invoiceId: creditCardPayments.invoiceId,
          amountMinor: creditCardPayments.amountMinor,
        })
        .from(creditCardPayments)
        .where(
          and(
            eq(creditCardPayments.organizationId, tx.organizationId),
            inArray(creditCardPayments.creditCardId, [...cardIds]),
            eq(creditCardPayments.status, "COMPLETED"),
          ),
        ),
    ]);

    const itemsByInv = new Map<string, bigint[]>();
    for (const it of itemRows) {
      const arr = itemsByInv.get(it.invoiceId) ?? [];
      arr.push(it.amountMinor);
      itemsByInv.set(it.invoiceId, arr);
    }

    const paysByInv = new Map<string, bigint[]>();
    for (const p of payRows) {
      const arr = paysByInv.get(p.invoiceId) ?? [];
      arr.push(p.amountMinor);
      paysByInv.set(p.invoiceId, arr);
    }

    for (const inv of invRows) {
      const totals = computeInvoiceTotals({
        status: inv.status as InvoiceStatus,
        dueDate: inv.dueDate,
        today,
        itemAmountsMinor: itemsByInv.get(inv.id) ?? [],
        paidAmountsMinor: paysByInv.get(inv.id) ?? [],
      });

      const dto: CreditCardInvoiceSummaryDto = {
        id: inv.id,
        organizationId: inv.organizationId,
        contextId: inv.contextId,
        creditCardId: inv.creditCardId,
        referenceYear: inv.referenceYear,
        referenceMonth: inv.referenceMonth,
        referenceYearMonth: formatReferenceYearMonth(
          inv.referenceYear,
          inv.referenceMonth,
        ),
        closingDate: inv.closingDate,
        dueDate: inv.dueDate,
        currencyCode: inv.currencyCode.trim(),
        status: inv.status as InvoiceStatus,
        effectiveStatus: totals.effectiveStatus,
        totalAmountMinor: Number(totals.totalAmountMinor),
        paidAmountMinor: Number(totals.paidAmountMinor),
        remainingAmountMinor: Number(totals.remainingAmountMinor),
        creditBalanceMinor: Number(totals.creditBalanceMinor),
        closedAt: inv.closedAt ? inv.closedAt.toISOString() : null,
        rolledFromInvoiceId: inv.rolledFromInvoiceId ?? null,
        rolledToInvoiceId: inv.rolledToInvoiceId ?? null,
        paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
      };
      result.get(inv.creditCardId)!.push(dto);
    }

    return result;
  }

  /**
   * CreditCardCommittedPort implementation (PD-02 Option A, ADR-019):
   * Includes all CLOSED & PARTIALLY_PAID invoices with remaining > 0,
   * any past-closing OPEN invoices, plus the single current-cycle OPEN invoice
   * (first OPEN with closingDate >= asOfDate) while excluding future installment months.
   */
  async listCommittedInvoicesInTx(
    tx: TenantTransaction,
    contextId: string,
    asOfDate: string,
  ): Promise<CommittedCardInvoiceRef[]> {
    const byContext = await this.listCommittedInvoicesForContextsInTx(
      tx,
      [contextId],
      asOfDate,
    );
    return byContext.get(contextId) ?? [];
  }

  async listCommittedInvoicesForContextsInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    asOfDate: string,
  ): Promise<Map<string, CommittedCardInvoiceRef[]>> {
    const result = new Map<string, CommittedCardInvoiceRef[]>();
    for (const cid of contextIds) {
      result.set(cid, []);
    }
    if (contextIds.length === 0) return result;

    const cards = await tx.db
      .select({
        id: creditCards.id,
        contextId: creditCards.contextId,
        name: creditCards.name,
        currencyCode: creditCards.currencyCode,
      })
      .from(creditCards)
      .where(
        and(
          eq(creditCards.organizationId, tx.organizationId),
          inArray(creditCards.contextId, [...contextIds]),
        ),
      );

    if (cards.length === 0) return result;

    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const summariesMap = await this.loadInvoiceSummariesForCardsInTx(
      tx,
      cards.map((c) => c.id),
      asOfDate,
    );

    for (const [cardId, invs] of summariesMap.entries()) {
      const card = cardMap.get(cardId)!;
      const list = result.get(card.contextId) ?? [];
      let includedFirstUpcomingOpen = false;

      for (const inv of invs) {
        if (inv.status === "PAID" || inv.status === "ROLLED_OVER") continue;
        const remaining = BigInt(inv.remainingAmountMinor);

        if (inv.status === "CLOSED" || inv.status === "PARTIALLY_PAID") {
          if (remaining > 0n) {
            list.push({
              invoiceId: inv.id,
              creditCardId: cardId,
              contextId: card.contextId,
              cardName: card.name,
              currencyCode: inv.currencyCode,
              dueDate: inv.dueDate,
              closingDate: inv.closingDate,
              remainingAmountMinor: remaining,
            });
          }
        } else if (inv.status === "OPEN") {
          if (inv.closingDate < asOfDate) {
            if (remaining > 0n) {
              list.push({
                invoiceId: inv.id,
                creditCardId: cardId,
                contextId: card.contextId,
                cardName: card.name,
                currencyCode: inv.currencyCode,
                dueDate: inv.dueDate,
                closingDate: inv.closingDate,
                remainingAmountMinor: remaining,
              });
            }
          } else if (!includedFirstUpcomingOpen) {
            includedFirstUpcomingOpen = true;
            if (remaining > 0n) {
              list.push({
                invoiceId: inv.id,
                creditCardId: cardId,
                contextId: card.contextId,
                cardName: card.name,
                currencyCode: inv.currencyCode,
                dueDate: inv.dueDate,
                closingDate: inv.closingDate,
                remainingAmountMinor: remaining,
              });
            }
          }
        }
      }
      result.set(card.contextId, list);
    }

    return result;
  }

  /**
   * CreditCardProjectionPort implementation (RF-045.2, RF-048, ADR-019):
   * Returns all ACTIVE dre_eligible=true invoice items whose invoice dueDate falls in [fromYm, toYm].
   */
  async listProjectionItemsInTx(
    tx: TenantTransaction,
    contextId: string,
    fromYm: string,
    toYm: string,
  ): Promise<CreditCardProjectionItemRef[]> {
    const [ty, tm] = toYm.split("-").map(Number);
    const fromDate = `${fromYm}-01`;
    const toDate = CivilDate.fromParts(ty, tm, daysInMonth(ty, tm)).toString();

    const rows = await tx.db
      .select({
        invoiceId: creditCardInvoices.id,
        invoiceStatus: creditCardInvoices.status,
        dueDate: creditCardInvoices.dueDate,
        currencyCode: creditCardInvoiceItems.currencyCode,
        amountMinor: creditCardInvoiceItems.amountMinor,
        categoryId: creditCardInvoiceItems.categoryId,
      })
      .from(creditCardInvoiceItems)
      .innerJoin(
        creditCardInvoices,
        eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
      )
      .where(
        and(
          eq(creditCardInvoiceItems.organizationId, tx.organizationId),
          eq(creditCardInvoiceItems.contextId, contextId),
          eq(creditCardInvoiceItems.status, "ACTIVE"),
          eq(creditCardInvoiceItems.dreEligible, true),
          gte(creditCardInvoices.dueDate, fromDate),
          lte(creditCardInvoices.dueDate, toDate),
        ),
      );

    return rows.map((r) => ({
      invoiceId: r.invoiceId,
      invoiceStatus: r.invoiceStatus,
      dueDate: r.dueDate,
      currencyCode: r.currencyCode.trim(),
      amountMinor: r.amountMinor,
      categoryId: r.categoryId ?? null,
    }));
  }
}
