import type {
  AnticipatableInstallmentsResponse,
  AnticipateCardInstallmentsRequest,
  AnticipateInstallmentsResponse,
  CancelCardPurchaseRequest,
  CardPurchasesPageDto,
  CreateCardPurchaseRequest,
  CreateCardPurchaseResponse,
  CreateCreditCardRequest,
  CreditCardDetailDto,
  CreditCardDto,
  CreditCardInvoiceItemDto,
  CreditCardInvoiceSummaryDto,
  CreditCardPurchaseDto,
  CreditCardStatus,
  DeleteCardPurchaseResponse,
  DeleteCreditCardResponse,
  FinancialWarning,
  InvoiceItemType,
  InvoiceStatus,
  ListCardPurchasesQuery,
  ListCreditCardsQuery,
  PurchaseStatus,
  RefundCardPurchaseRequest,
  RefundCardPurchaseResponse,
  ResolveTargetInvoiceResponse,
  UpdateCardPurchaseRequest,
  UpdateCreditCardRequest,
  UpdateCreditCardStatusRequest,
} from "@finance/contracts";
import {
  CivilDate,
  convertMoney,
  CurrencyRegistry,
  divideBigIntRoundHalfUp,
  ExchangeRate,
  InstallmentSplitter,
  Money,
} from "@finance/money";
import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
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
  DuplicateResourceError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import type { CurrencyService } from "../../currency/application/currency-service.ts";
import { financialAccounts } from "../../ledger/infrastructure/schema.ts";
import { validateCostCenterInContextInTx } from "../../organization/application/cost-center-validator.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import { computeCardLimitUsage } from "../domain/card-limit-calculator.ts";
import {
  addCalendarMonths,
  formatReferenceYearMonth,
  resolveInvoiceCycleDates,
  suggestTargetInvoicePeriod,
} from "../domain/invoice-cycle-resolver.ts";
import type { CreditRepository } from "../infrastructure/credit-repository.ts";
import {
  creditCardInvoiceItems,
  creditCardInvoices,
  creditCardPayments,
  creditCardPurchases,
  creditCards,
} from "../infrastructure/schema.ts";

export function toCreditCardDto(
  row: typeof creditCards.$inferSelect,
  invoices: readonly CreditCardInvoiceSummaryDto[],
  today: string,
): CreditCardDto {
  const limitCalc = computeCardLimitUsage(
    row.creditLimitMinor,
    invoices.map((i) => ({
      status: i.status,
      totalAmountMinor: BigInt(i.totalAmountMinor),
      paidAmountMinor: BigInt(i.paidAmountMinor),
    })),
  );

  const currentInvoiceSummary =
    invoices.find((i) =>
      (i.status === "CLOSED" || i.status === "PARTIALLY_PAID") &&
      i.remainingAmountMinor > 0
    ) ??
      invoices.find((i) =>
        i.status === "OPEN" &&
        i.closingDate < today &&
        i.remainingAmountMinor > 0
      ) ??
      invoices.find((i) => i.status === "OPEN" && i.closingDate >= today) ??
      invoices.find((i) => i.remainingAmountMinor > 0) ??
      invoices[0] ??
      null;

  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    name: row.name,
    issuer: row.issuer ?? null,
    holderName: row.holderName ?? null,
    lastFourDigits: row.lastFourDigits ? row.lastFourDigits.trim() : null,
    currencyCode: row.currencyCode.trim(),
    creditLimitMinor: Number(row.creditLimitMinor),
    usedLimitMinor: Number(limitCalc.usedLimitMinor),
    availableLimitMinor: Number(limitCalc.availableLimitMinor),
    isLimitExceeded: limitCalc.isLimitExceeded,
    exceededByMinor: Number(limitCalc.exceededByMinor),
    closingDay: row.closingDay,
    dueDay: row.dueDay,
    defaultPaymentAccountId: row.defaultPaymentAccountId ?? null,
    defaultMonthlyInterestRate: row.defaultMonthlyInterestRate,
    defaultFineRate: row.defaultFineRate,
    defaultIofDailyRate: row.defaultIofDailyRate,
    defaultIofAdditionalRate: row.defaultIofAdditionalRate,
    status: row.status as CreditCardStatus,
    currentInvoiceSummary,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPurchaseDto(
  row: typeof creditCardPurchases.$inferSelect,
): CreditCardPurchaseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    creditCardId: row.creditCardId,
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId ?? null,
    costCenterId: row.costCenterId ?? null,
    description: row.description,
    notes: row.notes ?? null,
    purchaseDate: row.purchaseDate,
    currencyCode: row.currencyCode.trim(),
    totalAmountMinor: Number(row.totalAmountMinor),
    originalAmountMinor: Number(row.originalAmountMinor),
    originalCurrencyCode: row.originalCurrencyCode.trim(),
    initialExchangeRate: row.initialExchangeRate,
    exchangeRateId: row.exchangeRateId ?? null,
    isInternational: row.isInternational,
    installmentsCount: row.installmentsCount,
    status: row.status as PurchaseStatus,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason ?? null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toInvoiceItemDto(
  row: typeof creditCardInvoiceItems.$inferSelect,
  purchaseMeta?: {
    isInternational: boolean;
    originalAmountMinor: number;
    originalCurrencyCode: string;
    initialExchangeRate: string;
  },
): CreditCardInvoiceItemDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    creditCardId: row.creditCardId,
    invoiceId: row.invoiceId,
    purchaseId: row.purchaseId ?? null,
    itemType: row.itemType as InvoiceItemType,
    installmentNo: row.installmentNo ?? null,
    totalInstallments: row.totalInstallments ?? null,
    description: row.description,
    amountMinor: Number(row.amountMinor),
    currencyCode: row.currencyCode.trim(),
    categoryId: row.categoryId ?? null,
    subcategoryId: row.subcategoryId ?? null,
    costCenterId: row.costCenterId ?? null,
    occurredDate: row.occurredDate,
    dreEligible: row.dreEligible,
    metadata: row.metadata ?? {},
    status: row.status as PurchaseStatus,
    isInternational: purchaseMeta?.isInternational,
    originalAmountMinor: purchaseMeta?.originalAmountMinor ?? null,
    originalCurrencyCode: purchaseMeta?.originalCurrencyCode ?? null,
    initialExchangeRate: purchaseMeta?.initialExchangeRate ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function buildLimitExceededWarning(
  cardDto: CreditCardDto,
): FinancialWarning | null {
  if (!cardDto.isLimitExceeded) return null;
  const formatted = Money.fromMinor(
    BigInt(cardDto.exceededByMinor),
    cardDto.currencyCode,
  ).format("pt-BR");
  return {
    code: "CREDIT_CARD_LIMIT_EXCEEDED",
    contextId: cardDto.contextId,
    currencyCode: cardDto.currencyCode,
    deficitMinor: cardDto.exceededByMinor,
    metadata: {
      creditCardId: cardDto.id,
      cardName: cardDto.name,
      exceededByMinor: cardDto.exceededByMinor,
    },
    message:
      `Limite do cartão "${cardDto.name}" excedido em ${formatted}. A operação foi registrada normalmente para refletir sua realidade financeira.`,
  };
}

export class CreditCardService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly creditRepo: CreditRepository,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  private async getContextInfoInTx(
    tx: TenantTransaction,
    contextId: string,
    requireActive = false,
  ): Promise<{ today: string; defaultCurrencyCode: string }> {
    const rows = await tx.db
      .select({
        timezone: financialContexts.timezone,
        defaultCurrencyCode: financialContexts.defaultCurrencyCode,
        status: financialContexts.status,
      })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);

    if (!rows[0]) {
      throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
    }
    if (requireActive && rows[0].status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Contextos arquivados não permitem alterações em cartões ou compras.",
        "CONTEXT_ARCHIVED",
      );
    }
    return {
      today: this.clock.today(rows[0].timezone).toString(),
      defaultCurrencyCode: rows[0].defaultCurrencyCode.trim(),
    };
  }

  private async findCardOrAuditAnomaly(
    tx: TenantTransaction,
    cardId: string,
    forUpdate = false,
  ): Promise<typeof creditCards.$inferSelect> {
    const card = await this.creditRepo.findCardByIdInTx(tx, cardId, forUpdate);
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
    return card;
  }

  private async findPurchaseOrAuditAnomaly(
    tx: TenantTransaction,
    purchaseId: string,
    forUpdate = false,
  ): Promise<typeof creditCardPurchases.$inferSelect> {
    const purchase = await this.creditRepo.findPurchaseByIdInTx(
      tx,
      purchaseId,
      forUpdate,
    );
    if (!purchase) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "credit_card_purchase",
        entityId: purchaseId,
      });
      throw new ResourceNotFoundError("Compra no cartão não encontrada.");
    }
    return purchase;
  }

  private async validateExpenseCategoryInTx(
    tx: TenantTransaction,
    contextId: string,
    categoryId: string,
    subcategoryId: string | null,
  ): Promise<void> {
    const catRows = await tx.db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.id, categoryId),
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, contextId),
        ),
      )
      .limit(1);

    const cat = catRows[0];
    if (!cat) {
      throw new ResourceNotFoundError(
        "Categoria não encontrada neste contexto financeiro.",
      );
    }
    if (cat.nature !== "EXPENSE") {
      throw new DomainInvariantError(
        `A categoria "${cat.name}" é de receita e não pode ser associada a uma compra no cartão.`,
      );
    }

    if (subcategoryId) {
      const subRows = await tx.db
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.id, subcategoryId),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
          ),
        )
        .limit(1);
      if (!subRows[0] || subRows[0].parentId !== categoryId) {
        throw new DomainInvariantError(
          "Subcategoria inválida ou não pertence à categoria selecionada.",
        );
      }
    }
  }

  private async validateDefaultPaymentAccountInTx(
    tx: TenantTransaction,
    contextId: string,
    accountId: string,
    cardCurrency: string,
  ): Promise<void> {
    const accRows = await tx.db
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, accountId),
          eq(financialAccounts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    const acc = accRows[0];
    if (!acc) {
      throw new ResourceNotFoundError(
        "Conta padrão de pagamento não encontrada.",
      );
    }
    if (acc.contextId !== contextId) {
      throw new DomainInvariantError(
        "A conta padrão de pagamento deve pertencer ao mesmo contexto financeiro do cartão.",
      );
    }
    if (acc.status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Não é possível vincular uma conta arquivada como conta padrão do cartão.",
        "ACCOUNT_ARCHIVED",
      );
    }
    if (acc.currencyCode.trim() !== cardCurrency) {
      throw new DomainInvariantError(
        `A conta padrão selecionada (${acc.currencyCode.trim()}) deve possuir a mesma moeda do cartão (${cardCurrency}).`,
        "CURRENCY_MISMATCH",
      );
    }
  }

  async buildCardDtoInTx(
    tx: TenantTransaction,
    card: typeof creditCards.$inferSelect,
    today?: string,
  ): Promise<CreditCardDto> {
    const effectiveToday = today ??
      (await this.getContextInfoInTx(tx, card.contextId)).today;
    const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
      tx,
      [card.id],
      effectiveToday,
    );
    return toCreditCardDto(card, invMap.get(card.id) ?? [], effectiveToday);
  }

  // =========================================================================
  // Card CRUD & Lifecycle (RF-043)
  // =========================================================================

  async listCards(
    organizationId: string,
    userId: string,
    contextId: string,
    query: ListCreditCardsQuery,
  ): Promise<CreditCardDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "card:read");
      const { today } = await this.getContextInfoInTx(tx, contextId);

      const conditions = [
        eq(creditCards.organizationId, tx.organizationId),
        eq(creditCards.contextId, contextId),
      ];
      if (!query.includeCancelled) {
        conditions.push(ne(creditCards.status, "CANCELLED"));
      }

      const cards = await tx.db
        .select()
        .from(creditCards)
        .where(and(...conditions))
        .orderBy(asc(creditCards.name));

      if (cards.length === 0) return [];

      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        cards.map((c) => c.id),
        today,
      );

      return cards.map((c) =>
        toCreditCardDto(c, invMap.get(c.id) ?? [], today)
      );
    });
  }

  async createCard(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateCreditCardRequest,
  ): Promise<CreditCardDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "card:manage");
      const { today, defaultCurrencyCode } = await this.getContextInfoInTx(
        tx,
        contextId,
        true,
      );
      const currencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : defaultCurrencyCode;

      const dup = await tx.db
        .select({ id: creditCards.id })
        .from(creditCards)
        .where(
          and(
            eq(creditCards.organizationId, tx.organizationId),
            eq(creditCards.contextId, contextId),
            sql`lower(${creditCards.name}) = lower(${input.name.trim()})`,
            inArray(creditCards.status, ["ACTIVE", "BLOCKED"]),
          ),
        )
        .limit(1);
      if (dup.length > 0) {
        throw new DuplicateResourceError(
          `Já existe um cartão ativo ou bloqueado com o nome "${input.name.trim()}" neste contexto.`,
        );
      }

      if (input.defaultPaymentAccountId) {
        await this.validateDefaultPaymentAccountInTx(
          tx,
          contextId,
          input.defaultPaymentAccountId,
          currencyCode,
        );
      }

      const cardId = generateUuidV7();
      const [created] = await tx.db
        .insert(creditCards)
        .values({
          id: cardId,
          organizationId: tx.organizationId,
          contextId,
          name: input.name.trim(),
          issuer: input.issuer ?? null,
          holderName: input.holderName ?? null,
          lastFourDigits: input.lastFourDigits ?? null,
          currencyCode,
          creditLimitMinor: BigInt(input.creditLimitMinor),
          closingDay: input.closingDay,
          dueDay: input.dueDay,
          defaultPaymentAccountId: input.defaultPaymentAccountId ?? null,
          defaultMonthlyInterestRate: input.defaultMonthlyInterestRate,
          defaultFineRate: input.defaultFineRate,
          defaultIofDailyRate: input.defaultIofDailyRate,
          defaultIofAdditionalRate: input.defaultIofAdditionalRate,
          status: "ACTIVE",
          createdByUserId: tx.userId,
        })
        .returning();

      // Open initial current invoice for smooth UX
      const initialPeriod = suggestTargetInvoicePeriod(
        created.closingDay,
        created.dueDay,
        CivilDate.parse(today),
      );
      await this.creditRepo.ensureInvoiceInTx(
        tx,
        created,
        initialPeriod.referenceYear,
        initialPeriod.referenceMonth,
      );

      await this.audit.log(tx, {
        contextId,
        action: "CREDIT_CARD_CREATED",
        entityType: "credit_card",
        entityId: cardId,
        afterState: {
          name: created.name,
          currencyCode,
          creditLimitMinor: Number(created.creditLimitMinor),
          closingDay: created.closingDay,
          dueDay: created.dueDay,
        },
      });

      return await this.buildCardDtoInTx(tx, created, today);
    });
  }

  async getCardDetail(
    organizationId: string,
    userId: string,
    cardId: string,
  ): Promise<CreditCardDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const card = await this.findCardOrAuditAnomaly(tx, cardId);
      await this.authz.requireContextPermission(
        tx,
        card.contextId,
        "card:read",
      );
      const { today } = await this.getContextInfoInTx(tx, card.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [card.id],
        today,
      );
      const invoices = invMap.get(card.id) ?? [];
      return {
        card: toCreditCardDto(card, invoices, today),
        invoices,
      };
    });
  }

  async updateCard(
    organizationId: string,
    userId: string,
    cardId: string,
    input: UpdateCreditCardRequest,
  ): Promise<{ card: CreditCardDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const card = await this.findCardOrAuditAnomaly(tx, cardId, true);
      await this.authz.requireContextPermission(
        tx,
        card.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, card.contextId, true);

      if (
        input.name &&
        input.name.trim().toLowerCase() !== card.name.toLowerCase()
      ) {
        const dup = await tx.db
          .select({ id: creditCards.id })
          .from(creditCards)
          .where(
            and(
              eq(creditCards.organizationId, tx.organizationId),
              eq(creditCards.contextId, card.contextId),
              sql`lower(${creditCards.name}) = lower(${input.name.trim()})`,
              inArray(creditCards.status, ["ACTIVE", "BLOCKED"]),
              ne(creditCards.id, card.id),
            ),
          )
          .limit(1);
        if (dup.length > 0) {
          throw new DuplicateResourceError(
            `Já existe outro cartão com o nome "${input.name.trim()}" neste contexto.`,
          );
        }
      }

      const nextCurrencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : card.currencyCode.trim();
      const currencyChanged = nextCurrencyCode !== card.currencyCode.trim();
      if (currencyChanged) {
        const cardRefs = await this.countCardOperationalRecordsInTx(tx, cardId);
        if (cardRefs.total > 0) {
          throw new DomainInvariantError(
            `Não é possível alterar a moeda do cartão "${card.name}" porque ele já possui ${cardRefs.total} registro(s) (${cardRefs.summary}).`,
            "RESOURCE_HAS_MOVEMENTS",
          );
        }
      }

      const nextDefaultAccountId = input.defaultPaymentAccountId !== undefined
        ? input.defaultPaymentAccountId
        : card.defaultPaymentAccountId;
      if (nextDefaultAccountId) {
        await this.validateDefaultPaymentAccountInTx(
          tx,
          card.contextId,
          nextDefaultAccountId,
          nextCurrencyCode,
        );
      }

      const nextClosingDay = input.closingDay ?? card.closingDay;
      const nextDueDay = input.dueDay ?? card.dueDay;

      const [updated] = await tx.db
        .update(creditCards)
        .set({
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.issuer !== undefined ? { issuer: input.issuer } : {}),
          ...(input.holderName !== undefined
            ? { holderName: input.holderName }
            : {}),
          ...(input.lastFourDigits !== undefined
            ? { lastFourDigits: input.lastFourDigits }
            : {}),
          ...(currencyChanged ? { currencyCode: nextCurrencyCode } : {}),
          ...(input.creditLimitMinor !== undefined
            ? { creditLimitMinor: BigInt(input.creditLimitMinor) }
            : {}),
          ...(input.closingDay !== undefined
            ? { closingDay: input.closingDay }
            : {}),
          ...(input.dueDay !== undefined ? { dueDay: input.dueDay } : {}),
          ...(input.defaultPaymentAccountId !== undefined
            ? { defaultPaymentAccountId: input.defaultPaymentAccountId }
            : {}),
          ...(input.defaultMonthlyInterestRate !== undefined
            ? { defaultMonthlyInterestRate: input.defaultMonthlyInterestRate }
            : {}),
          ...(input.defaultFineRate !== undefined
            ? { defaultFineRate: input.defaultFineRate }
            : {}),
          ...(input.defaultIofDailyRate !== undefined
            ? { defaultIofDailyRate: input.defaultIofDailyRate }
            : {}),
          ...(input.defaultIofAdditionalRate !== undefined
            ? { defaultIofAdditionalRate: input.defaultIofAdditionalRate }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(creditCards.id, card.id))
        .returning();

      // RF-043.2: Only OPEN invoices receive updated closing/due dates (or empty currency change)
      if (
        input.closingDay !== undefined ||
        input.dueDay !== undefined ||
        currencyChanged
      ) {
        const openInvoices = await tx.db
          .select()
          .from(creditCardInvoices)
          .where(
            and(
              eq(creditCardInvoices.organizationId, tx.organizationId),
              eq(creditCardInvoices.creditCardId, card.id),
              eq(creditCardInvoices.status, "OPEN"),
            ),
          );
        for (const inv of openInvoices) {
          const newDates = resolveInvoiceCycleDates(
            nextClosingDay,
            nextDueDay,
            inv.referenceYear,
            inv.referenceMonth,
          );
          await tx.db
            .update(creditCardInvoices)
            .set({
              ...(input.closingDay !== undefined || input.dueDay !== undefined
                ? {
                  closingDate: newDates.closingDate.toString(),
                  dueDate: newDates.dueDate.toString(),
                }
                : {}),
              ...(currencyChanged ? { currencyCode: nextCurrencyCode } : {}),
              updatedAt: new Date(),
            })
            .where(eq(creditCardInvoices.id, inv.id));
        }
      }

      await this.audit.log(tx, {
        contextId: card.contextId,
        action: "CREDIT_CARD_UPDATED",
        entityType: "credit_card",
        entityId: card.id,
        beforeState: {
          name: card.name,
          creditLimitMinor: Number(card.creditLimitMinor),
          closingDay: card.closingDay,
          dueDay: card.dueDay,
        },
        afterState: {
          name: updated.name,
          creditLimitMinor: Number(updated.creditLimitMinor),
          closingDay: updated.closingDay,
          dueDay: updated.dueDay,
        },
      });

      const dto = await this.buildCardDtoInTx(tx, updated);
      const limitWarn = buildLimitExceededWarning(dto);
      return {
        card: dto,
        warnings: limitWarn ? [limitWarn] : [],
      };
    });
  }

  async updateCardStatus(
    organizationId: string,
    userId: string,
    cardId: string,
    input: UpdateCreditCardStatusRequest,
  ): Promise<CreditCardDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const card = await this.findCardOrAuditAnomaly(tx, cardId, true);
      await this.authz.requireContextPermission(
        tx,
        card.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, card.contextId, true);

      if (card.status === "CANCELLED" && input.status !== "CANCELLED") {
        throw new DomainInvariantError(
          "Cartões cancelados não podem ser reativados.",
        );
      }

      const [updated] = await tx.db
        .update(creditCards)
        .set({ status: input.status, updatedAt: new Date() })
        .where(eq(creditCards.id, card.id))
        .returning();

      await this.audit.log(tx, {
        contextId: card.contextId,
        action: "CREDIT_CARD_STATUS_CHANGED",
        entityType: "credit_card",
        entityId: card.id,
        beforeState: { status: card.status },
        afterState: { status: updated.status },
      });

      return await this.buildCardDtoInTx(tx, updated);
    });
  }

  async deleteCard(
    organizationId: string,
    userId: string,
    cardId: string,
  ): Promise<DeleteCreditCardResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const card = await this.findCardOrAuditAnomaly(tx, cardId, true);
      await this.authz.requireContextPermission(
        tx,
        card.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, card.contextId, true);

      const refs = await this.countCardOperationalRecordsInTx(tx, cardId);
      if (refs.total > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir o cartão "${card.name}" porque ele possui ${refs.total} vínculo(s) ou movimentação(ões) (${refs.summary}). Cancele-o em vez de excluir.`,
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      await tx.db
        .delete(creditCardInvoices)
        .where(
          and(
            eq(creditCardInvoices.organizationId, tx.organizationId),
            eq(creditCardInvoices.creditCardId, cardId),
          ),
        );
      await tx.db
        .delete(creditCards)
        .where(
          and(
            eq(creditCards.id, cardId),
            eq(creditCards.organizationId, tx.organizationId),
          ),
        );

      await this.audit.log(tx, {
        contextId: card.contextId,
        action: "CREDIT_CARD_DELETED",
        entityType: "credit_card",
        entityId: card.id,
        beforeState: {
          name: card.name,
          currencyCode: card.currencyCode.trim(),
          status: card.status,
        },
      });

      return { deletedCardId: cardId };
    });
  }

  private async countCardOperationalRecordsInTx(
    tx: TenantTransaction,
    cardId: string,
  ): Promise<{ total: number; summary: string }> {
    const res = await tx.db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM credit_card_purchases WHERE organization_id = ${tx.organizationId} AND credit_card_id = ${cardId}::uuid) AS purchases,
        (SELECT COUNT(*)::int FROM credit_card_invoice_items WHERE organization_id = ${tx.organizationId} AND credit_card_id = ${cardId}::uuid) AS items,
        (SELECT COUNT(*)::int FROM credit_card_payments WHERE organization_id = ${tx.organizationId} AND credit_card_id = ${cardId}::uuid) AS payments
    `);
    const r = (res as unknown as Array<Record<string, number>>)[0] ?? {};
    const purchases = Number(r.purchases ?? 0);
    const items = Number(r.items ?? 0);
    const payments = Number(r.payments ?? 0);
    const total = purchases + items + payments;
    const parts: string[] = [];
    if (purchases > 0) parts.push(`${purchases} compra(s)`);
    if (items > 0) parts.push(`${items} item(ns) de fatura`);
    if (payments > 0) parts.push(`${payments} pagamento(s)`);
    return { total, summary: parts.join(", ") };
  }

  // =========================================================================
  // Purchases, Target Invoice Resolution, Refunds & Anticipation
  // =========================================================================

  async resolveTargetInvoice(
    organizationId: string,
    userId: string,
    cardId: string,
    purchaseDateStr: string,
  ): Promise<ResolveTargetInvoiceResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const card = await this.findCardOrAuditAnomaly(tx, cardId);
      try {
        await this.authz.requireContextPermission(
          tx,
          card.contextId,
          "card:purchase",
        );
      } catch {
        await this.authz.requireContextPermission(
          tx,
          card.contextId,
          "card:read",
        );
      }

      const { today } = await this.getContextInfoInTx(tx, card.contextId);
      const purchaseDate = CivilDate.parse(purchaseDateStr);
      const suggested = suggestTargetInvoicePeriod(
        card.closingDay,
        card.dueDay,
        purchaseDate,
      );

      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [card.id],
        today,
      );
      const allInvoices = invMap.get(card.id) ?? [];
      const suggestedExisting = allInvoices.find(
        (i) =>
          i.referenceYear === suggested.referenceYear &&
          i.referenceMonth === suggested.referenceMonth,
      );

      return {
        suggestedPeriod: {
          referenceYear: suggested.referenceYear,
          referenceMonth: suggested.referenceMonth,
          referenceYearMonth: suggested.referenceYearMonth,
          closingDate: suggested.closingDate.toString(),
          dueDate: suggested.dueDate.toString(),
          suggestedInvoiceId: suggestedExisting?.id ?? null,
          suggestedInvoiceStatus: suggestedExisting?.status ?? null,
        },
        availableOpenInvoices: allInvoices.filter((i) => i.status === "OPEN"),
      };
    });
  }

  async listPurchases(
    organizationId: string,
    userId: string,
    cardId: string,
    query: ListCardPurchasesQuery,
  ): Promise<CardPurchasesPageDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const card = await this.findCardOrAuditAnomaly(tx, cardId);
      await this.authz.requireContextPermission(
        tx,
        card.contextId,
        "card:read",
      );

      const conditions = [
        eq(creditCardPurchases.organizationId, tx.organizationId),
        eq(creditCardPurchases.creditCardId, card.id),
      ];
      if (!query.includeCancelled) {
        conditions.push(eq(creditCardPurchases.status, "ACTIVE"));
      }
      if (query.from) {
        conditions.push(gte(creditCardPurchases.purchaseDate, query.from));
      }
      if (query.to) {
        conditions.push(lte(creditCardPurchases.purchaseDate, query.to));
      }
      if (query.categoryId) {
        conditions.push(eq(creditCardPurchases.categoryId, query.categoryId));
      }
      if (query.invoiceId) {
        const itemsInInv = await tx.db
          .select({ purchaseId: creditCardInvoiceItems.purchaseId })
          .from(creditCardInvoiceItems)
          .where(
            and(
              eq(creditCardInvoiceItems.organizationId, tx.organizationId),
              eq(creditCardInvoiceItems.invoiceId, query.invoiceId),
              eq(creditCardInvoiceItems.status, "ACTIVE"),
              sql`${creditCardInvoiceItems.purchaseId} IS NOT NULL`,
            ),
          );
        const ids = Array.from(
          new Set(
            itemsInInv.map((x) => x.purchaseId).filter((id): id is string =>
              Boolean(id)
            ),
          ),
        );
        if (ids.length === 0) {
          return {
            items: [],
            pagination: {
              page: query.page,
              pageSize: query.pageSize,
              totalItems: 0,
              totalPages: 0,
            },
          };
        }
        conditions.push(inArray(creditCardPurchases.id, ids));
      }

      const countRows = await tx.db
        .select({ count: sql<number>`count(*)::int` })
        .from(creditCardPurchases)
        .where(and(...conditions));
      const totalItems = countRows[0]?.count ?? 0;

      const offset = (query.page - 1) * query.pageSize;
      const rows = await tx.db
        .select()
        .from(creditCardPurchases)
        .where(and(...conditions))
        .orderBy(
          desc(creditCardPurchases.purchaseDate),
          desc(creditCardPurchases.createdAt),
        )
        .limit(query.pageSize)
        .offset(offset);

      return {
        items: rows.map(toPurchaseDto),
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          totalItems,
          totalPages: totalItems === 0
            ? 0
            : Math.ceil(totalItems / query.pageSize),
        },
      };
    });
  }

  async createPurchase(
    organizationId: string,
    userId: string,
    cardId: string,
    input: CreateCardPurchaseRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: CreateCardPurchaseResponse;
    warnings: FinancialWarning[];
  }> {
    let warnings: FinancialWarning[] = [];
    const result = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        const res = await executeIdempotent(
          tx,
          {
            idempotencyKey,
            method: "POST",
            path: `/api/v1/credit-cards/${cardId}/purchases`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            const card = await this.findCardOrAuditAnomaly(tx, cardId, true);
            await this.authz.requireContextPermission(
              tx,
              card.contextId,
              "card:purchase",
            );
            await this.getContextInfoInTx(tx, card.contextId, true);

            if (card.status === "BLOCKED") {
              throw new DomainInvariantError(
                `O cartão "${card.name}" está bloqueado para novas compras. Desbloqueie o cartão para lançar esta compra.`,
                "CREDIT_CARD_BLOCKED_OR_CANCELLED",
              );
            }
            if (card.status === "CANCELLED") {
              throw new DomainInvariantError(
                `O cartão "${card.name}" está cancelado e não aceita novas compras.`,
                "CREDIT_CARD_BLOCKED_OR_CANCELLED",
              );
            }

            await this.validateExpenseCategoryInTx(
              tx,
              card.contextId,
              input.categoryId,
              input.subcategoryId ?? null,
            );
            await validateCostCenterInContextInTx(
              tx,
              card.contextId,
              input.costCenterId ?? null,
            );

            const cardCurrency = card.currencyCode.trim();
            const originalCurrency = input.originalCurrencyCode
              ? CurrencyRegistry.get(input.originalCurrencyCode).code
              : cardCurrency;
            const originalMoney = Money.fromMinor(
              input.originalAmountMinor,
              originalCurrency,
            );
            const isInternational = originalCurrency !== cardCurrency;

            let totalAmountMinor: bigint;
            let initialExchangeRate = "1.00000000";
            let exchangeRateId: string | null = null;

            if (!isInternational) {
              if (
                input.convertedTotalAmountMinor !== undefined &&
                input.convertedTotalAmountMinor !== input.originalAmountMinor
              ) {
                throw new DomainInvariantError(
                  "Para compras na mesma moeda do cartão, o valor convertido deve ser igual ao valor original.",
                );
              }
              totalAmountMinor = originalMoney.amountMinor;
            } else {
              if (input.customExchangeRate) {
                const rate = ExchangeRate.of(
                  originalCurrency,
                  cardCurrency,
                  input.customExchangeRate,
                );
                initialExchangeRate = rate.rateString;
                totalAmountMinor = input.convertedTotalAmountMinor !== undefined
                  ? BigInt(input.convertedTotalAmountMinor)
                  : convertMoney(originalMoney, cardCurrency, rate).amountMinor;
              } else if (input.convertedTotalAmountMinor !== undefined) {
                totalAmountMinor = BigInt(input.convertedTotalAmountMinor);
                const origUnits = 10n **
                  BigInt(CurrencyRegistry.get(originalCurrency).minorUnits);
                const cardUnits = 10n **
                  BigInt(CurrencyRegistry.get(cardCurrency).minorUnits);
                const scaled = divideBigIntRoundHalfUp(
                  totalAmountMinor * origUnits * 100_000_000n,
                  originalMoney.amountMinor * cardUnits,
                );
                initialExchangeRate = ExchangeRate.of(
                  originalCurrency,
                  cardCurrency,
                  scaled > 0n ? scaled : 1n,
                ).rateString;
              } else {
                const resolved = await this.currencyService.resolveRateInTx(
                  tx,
                  originalCurrency,
                  cardCurrency,
                  input.purchaseDate,
                );
                initialExchangeRate = resolved.rate;
                exchangeRateId = resolved.id;
                totalAmountMinor = convertMoney(
                  originalMoney,
                  cardCurrency,
                  resolved.rate,
                ).amountMinor;
              }
            }

            if (totalAmountMinor <= 0n) {
              throw new DomainInvariantError(
                "O valor convertido da compra deve ser positivo.",
                "NEGATIVE_OR_ZERO_AMOUNT",
              );
            }

            // Validate installments
            let installmentAmounts: readonly bigint[];
            if (input.customInstallmentsMinor) {
              installmentAmounts = input.customInstallmentsMinor.map((n) =>
                BigInt(n)
              );
              const sum = installmentAmounts.reduce((a, b) => a + b, 0n);
              if (sum !== totalAmountMinor) {
                throw new DomainInvariantError(
                  "A soma das parcelas informadas deve ser exatamente igual ao valor total da compra.",
                );
              }
            } else {
              installmentAmounts = InstallmentSplitter.splitMinor(
                totalAmountMinor,
                input.installmentsCount,
              );
            }

            // Resolve starting invoice (manual override or smart cutoff PD-01 + retroactive NEXT_OPEN)
            let startPeriod: { referenceYear: number; referenceMonth: number };
            if (input.targetInvoiceId) {
              const targetInv = await this.creditRepo.findInvoiceByIdInTx(
                tx,
                input.targetInvoiceId,
                true,
              );
              if (!targetInv || targetInv.creditCardId !== card.id) {
                throw new ResourceNotFoundError(
                  "Fatura de destino não encontrada para este cartão.",
                );
              }
              if (targetInv.status !== "OPEN") {
                throw new DomainInvariantError(
                  "A fatura selecionada já está fechada ou quitada. Reabra a fatura antes (caso não tenha sido paga) ou selecione outra fatura aberta.",
                  "INVOICE_IMMUTABLE_STATE",
                );
              }
              startPeriod = {
                referenceYear: targetInv.referenceYear,
                referenceMonth: targetInv.referenceMonth,
              };
            } else if (
              input.targetReferenceYear !== undefined &&
              input.targetReferenceMonth !== undefined
            ) {
              const inv = await this.creditRepo.ensureInvoiceInTx(
                tx,
                card,
                input.targetReferenceYear,
                input.targetReferenceMonth,
              );
              if (inv.status !== "OPEN") {
                throw new DomainInvariantError(
                  `A fatura de ${
                    formatReferenceYearMonth(
                      inv.referenceYear,
                      inv.referenceMonth,
                    )
                  } já está fechada ou quitada. Reabra a fatura antes (caso não tenha sido paga) ou escolha outra fatura aberta.`,
                  "INVOICE_IMMUTABLE_STATE",
                );
              }
              startPeriod = {
                referenceYear: inv.referenceYear,
                referenceMonth: inv.referenceMonth,
              };
            } else {
              const suggested = suggestTargetInvoicePeriod(
                card.closingDay,
                card.dueDay,
                CivilDate.parse(input.purchaseDate),
              );
              let candidatePeriod = {
                referenceYear: suggested.referenceYear,
                referenceMonth: suggested.referenceMonth,
              };

              let candidateInv = await this.creditRepo.ensureInvoiceInTx(
                tx,
                card,
                candidatePeriod.referenceYear,
                candidatePeriod.referenceMonth,
              );

              if (candidateInv.status !== "OPEN") {
                if (input.allocationPolicy === "EXACT_OR_ERROR") {
                  throw new DomainInvariantError(
                    `A fatura sugerida (${
                      formatReferenceYearMonth(
                        candidateInv.referenceYear,
                        candidateInv.referenceMonth,
                      )
                    }) já está fechada ou paga. Reabra a fatura (se ainda não paga) ou selecione uma fatura aberta.`,
                    "INVOICE_IMMUTABLE_STATE",
                  );
                }

                // NEXT_OPEN: find next OPEN invoice seamlessly for retroactive entries
                let foundOpen = false;
                for (let offset = 1; offset <= 36; offset++) {
                  const nextPeriod = addCalendarMonths(
                    suggested.referenceYear,
                    suggested.referenceMonth,
                    offset,
                  );
                  const nextInv = await this.creditRepo.ensureInvoiceInTx(
                    tx,
                    card,
                    nextPeriod.referenceYear,
                    nextPeriod.referenceMonth,
                  );
                  if (nextInv.status === "OPEN") {
                    candidatePeriod = nextPeriod;
                    candidateInv = nextInv;
                    foundOpen = true;
                    break;
                  }
                }
                if (!foundOpen) {
                  throw new DomainInvariantError(
                    "Não foi possível localizar uma fatura aberta disponível para alocar a compra.",
                    "INVOICE_IMMUTABLE_STATE",
                  );
                }
              }

              startPeriod = candidatePeriod;
            }

            // Ensure all N sequential invoices in batch (< 50ms even for 120x)
            const neededPeriods = Array.from(
              { length: input.installmentsCount },
              (_, idx) =>
                addCalendarMonths(
                  startPeriod.referenceYear,
                  startPeriod.referenceMonth,
                  idx,
                ),
            );
            const invoicesByYm = await this.creditRepo.ensureInvoicesBatchInTx(
              tx,
              card,
              neededPeriods,
            );

            for (const p of neededPeriods) {
              const ym = formatReferenceYearMonth(
                p.referenceYear,
                p.referenceMonth,
              );
              const inv = invoicesByYm.get(ym);
              if (!inv || inv.status !== "OPEN") {
                throw new DomainInvariantError(
                  `A fatura futura ${ym} já se encontra fechada ou quitada e não pode receber parcelas.`,
                  "INVOICE_IMMUTABLE_STATE",
                );
              }
            }

            const purchaseId = generateUuidV7();
            const [createdPurchase] = await tx.db
              .insert(creditCardPurchases)
              .values({
                id: purchaseId,
                organizationId: tx.organizationId,
                contextId: card.contextId,
                creditCardId: card.id,
                categoryId: input.categoryId,
                subcategoryId: input.subcategoryId ?? null,
                costCenterId: input.costCenterId ?? null,
                description: input.description.trim(),
                notes: input.notes ?? null,
                purchaseDate: input.purchaseDate,
                currencyCode: cardCurrency,
                totalAmountMinor: totalAmountMinor,
                originalAmountMinor: originalMoney.amountMinor,
                originalCurrencyCode: originalCurrency,
                initialExchangeRate,
                exchangeRateId,
                isInternational,
                installmentsCount: input.installmentsCount,
                status: "ACTIVE",
                createdByUserId: tx.userId,
              })
              .returning();

            const itemsToInsert = installmentAmounts.map((amt, idx) => {
              const period = neededPeriods[idx];
              const ym = formatReferenceYearMonth(
                period.referenceYear,
                period.referenceMonth,
              );
              const inv = invoicesByYm.get(ym)!;
              const installmentNo = idx + 1;
              const itemDesc = input.installmentsCount > 1
                ? `${createdPurchase.description} (${installmentNo}/${input.installmentsCount})`
                : createdPurchase.description;

              return {
                id: generateUuidV7(),
                organizationId: tx.organizationId,
                contextId: card.contextId,
                creditCardId: card.id,
                invoiceId: inv.id,
                purchaseId,
                itemType: "PURCHASE_INSTALLMENT" as const,
                installmentNo,
                totalInstallments: input.installmentsCount,
                description: itemDesc,
                amountMinor: amt,
                currencyCode: cardCurrency,
                categoryId: input.categoryId,
                subcategoryId: input.subcategoryId ?? null,
                costCenterId: input.costCenterId ?? null,
                occurredDate: input.purchaseDate,
                dreEligible: true,
                metadata: isInternational
                  ? {
                    isInternational: true,
                    originalAmountMinor: Number(originalMoney.amountMinor),
                    originalCurrencyCode: originalCurrency,
                    initialExchangeRate,
                  }
                  : {},
                status: "ACTIVE" as const,
                createdByUserId: tx.userId,
              };
            });

            const insertedItems = await tx.db
              .insert(creditCardInvoiceItems)
              .values(itemsToInsert)
              .returning();

            const cardDto = await this.buildCardDtoInTx(tx, card);

            await this.audit.log(tx, {
              contextId: card.contextId,
              action: "CREDIT_CARD_PURCHASE_CREATED",
              entityType: "credit_card_purchase",
              entityId: purchaseId,
              afterState: {
                creditCardId: card.id,
                description: createdPurchase.description,
                totalAmountMinor: Number(totalAmountMinor),
                installmentsCount: input.installmentsCount,
                isInternational,
                originalAmountMinor: Number(originalMoney.amountMinor),
                originalCurrencyCode: originalCurrency,
                startYearMonth: formatReferenceYearMonth(
                  startPeriod.referenceYear,
                  startPeriod.referenceMonth,
                ),
              },
            });

            const purchaseMeta = isInternational
              ? {
                isInternational: true,
                originalAmountMinor: Number(originalMoney.amountMinor),
                originalCurrencyCode: originalCurrency,
                initialExchangeRate,
              }
              : undefined;

            return {
              purchase: toPurchaseDto(createdPurchase),
              items: insertedItems.map((it) =>
                toInvoiceItemDto(it, purchaseMeta)
              ),
              card: cardDto,
            };
          },
        );

        const limitWarn = buildLimitExceededWarning(res.body.card);
        if (limitWarn) {
          warnings = [limitWarn];
        }
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async cancelPurchase(
    organizationId: string,
    userId: string,
    purchaseId: string,
    input: CancelCardPurchaseRequest,
  ): Promise<{ purchase: CreditCardPurchaseDto; card: CreditCardDto }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const purchase = await this.findPurchaseOrAuditAnomaly(
        tx,
        purchaseId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        purchase.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, purchase.contextId, true);

      if (purchase.status === "CANCELLED") {
        throw new DomainInvariantError("Esta compra já foi cancelada.");
      }

      const card = await this.findCardOrAuditAnomaly(
        tx,
        purchase.creditCardId,
        true,
      );

      const itemRows = await tx.db
        .select({
          item: creditCardInvoiceItems,
          invoiceStatus: creditCardInvoices.status,
        })
        .from(creditCardInvoiceItems)
        .innerJoin(
          creditCardInvoices,
          eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
        )
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.purchaseId, purchase.id),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
          ),
        );

      const hasClosedOrPaidInvoice = itemRows.some((r) =>
        r.invoiceStatus !== "OPEN"
      );
      if (hasClosedOrPaidInvoice) {
        throw new DomainInvariantError(
          "Esta compra já possui parcelas em fatura fechada ou paga. Para preservar o histórico, registre um estorno/reembolso na fatura.",
          "INVOICE_IMMUTABLE_STATE",
        );
      }

      const invoiceIds = Array.from(
        new Set(itemRows.map((r) => r.item.invoiceId)),
      );
      if (invoiceIds.length > 0) {
        const payRows = await tx.db
          .select({ id: creditCardPayments.id })
          .from(creditCardPayments)
          .where(
            and(
              eq(creditCardPayments.organizationId, tx.organizationId),
              inArray(creditCardPayments.invoiceId, invoiceIds),
              eq(creditCardPayments.status, "COMPLETED"),
            ),
          )
          .limit(1);
        if (payRows.length > 0) {
          throw new DomainInvariantError(
            "Já existe pagamento antecipado na fatura desta compra. Registre um estorno/reembolso para ajustar o saldo.",
            "INVOICE_IMMUTABLE_STATE",
          );
        }
      }

      const [updatedPurchase] = await tx.db
        .update(creditCardPurchases)
        .set({
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledByUserId: tx.userId,
          cancellationReason: input.reason,
          updatedAt: new Date(),
        })
        .where(eq(creditCardPurchases.id, purchase.id))
        .returning();

      await tx.db
        .update(creditCardInvoiceItems)
        .set({ status: "CANCELLED", updatedAt: new Date() })
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.purchaseId, purchase.id),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
          ),
        );

      await this.audit.log(tx, {
        contextId: purchase.contextId,
        action: "CREDIT_CARD_PURCHASE_CANCELLED",
        entityType: "credit_card_purchase",
        entityId: purchase.id,
        beforeState: { status: purchase.status },
        afterState: { status: "CANCELLED", reason: input.reason },
      });

      const cardDto = await this.buildCardDtoInTx(tx, card);
      return { purchase: toPurchaseDto(updatedPurchase), card: cardDto };
    });
  }

  async updatePurchase(
    organizationId: string,
    userId: string,
    purchaseId: string,
    input: UpdateCardPurchaseRequest,
  ): Promise<CreateCardPurchaseResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const purchase = await this.findPurchaseOrAuditAnomaly(
        tx,
        purchaseId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        purchase.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, purchase.contextId, true);

      if (purchase.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas compras ativas podem ser editadas.",
          "INVOICE_NOT_OPEN_FOR_EDIT",
        );
      }

      const card = await this.findCardOrAuditAnomaly(
        tx,
        purchase.creditCardId,
        true,
      );

      const itemRows = await tx.db
        .select({
          item: creditCardInvoiceItems,
          invoiceStatus: creditCardInvoices.status,
        })
        .from(creditCardInvoiceItems)
        .innerJoin(
          creditCardInvoices,
          eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
        )
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.purchaseId, purchase.id),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
          ),
        )
        .orderBy(asc(creditCardInvoiceItems.installmentNo));

      if (itemRows.some((r) => r.invoiceStatus !== "OPEN")) {
        throw new DomainInvariantError(
          "Esta compra possui parcelas em fatura fechada, rolada ou paga e não pode ser editada diretamente.",
          "INVOICE_NOT_OPEN_FOR_EDIT",
        );
      }

      const invoiceIds = Array.from(
        new Set(itemRows.map((r) => r.item.invoiceId)),
      );
      if (invoiceIds.length > 0) {
        const payRows = await tx.db
          .select({ id: creditCardPayments.id })
          .from(creditCardPayments)
          .where(
            and(
              eq(creditCardPayments.organizationId, tx.organizationId),
              inArray(creditCardPayments.invoiceId, invoiceIds),
              eq(creditCardPayments.status, "COMPLETED"),
            ),
          )
          .limit(1);
        if (payRows.length > 0) {
          throw new DomainInvariantError(
            "Já existe pagamento antecipado registrado na fatura desta compra.",
            "INVOICE_NOT_OPEN_FOR_EDIT",
          );
        }
      }

      const nextCategoryId = input.categoryId ?? purchase.categoryId;
      const nextSubcategoryId = input.subcategoryId !== undefined
        ? input.subcategoryId
        : purchase.subcategoryId;
      const nextCostCenterId = input.costCenterId !== undefined
        ? input.costCenterId
        : purchase.costCenterId;

      if (
        input.categoryId !== undefined || input.subcategoryId !== undefined
      ) {
        await this.validateExpenseCategoryInTx(
          tx,
          purchase.contextId,
          nextCategoryId,
          nextSubcategoryId,
        );
      }
      if (input.costCenterId !== undefined) {
        await validateCostCenterInContextInTx(
          tx,
          purchase.contextId,
          nextCostCenterId,
        );
      }

      const cardCurrency = card.currencyCode.trim();
      const nextOriginalCurrency = input.originalCurrencyCode
        ? CurrencyRegistry.get(input.originalCurrencyCode).code
        : purchase.originalCurrencyCode.trim();
      const nextOriginalAmountMinor = input.originalAmountMinor !== undefined
        ? BigInt(input.originalAmountMinor)
        : purchase.originalAmountMinor;
      const nextPurchaseDate = input.purchaseDate ?? purchase.purchaseDate;
      const originalMoney = Money.fromMinor(
        nextOriginalAmountMinor,
        nextOriginalCurrency,
      );
      const nextIsInternational = nextOriginalCurrency !== cardCurrency;

      let nextTotalAmountMinor = purchase.totalAmountMinor;
      let nextExchangeRate = purchase.initialExchangeRate;
      let nextExchangeRateId = purchase.exchangeRateId;

      const amountOrCurrencyChanged = input.originalAmountMinor !== undefined ||
        input.originalCurrencyCode !== undefined ||
        input.customExchangeRate !== undefined ||
        input.convertedTotalAmountMinor !== undefined ||
        input.purchaseDate !== undefined;

      if (amountOrCurrencyChanged) {
        if (!nextIsInternational) {
          if (
            input.convertedTotalAmountMinor !== undefined &&
            BigInt(input.convertedTotalAmountMinor) !==
              originalMoney.amountMinor
          ) {
            throw new DomainInvariantError(
              "Para compras na mesma moeda do cartão, o valor convertido deve ser igual ao valor original.",
            );
          }
          nextTotalAmountMinor = originalMoney.amountMinor;
          nextExchangeRate = "1.00000000";
          nextExchangeRateId = null;
        } else if (input.customExchangeRate) {
          const rate = ExchangeRate.of(
            nextOriginalCurrency,
            cardCurrency,
            input.customExchangeRate,
          );
          nextExchangeRate = rate.rateString;
          nextExchangeRateId = null;
          nextTotalAmountMinor = input.convertedTotalAmountMinor !== undefined
            ? BigInt(input.convertedTotalAmountMinor)
            : convertMoney(originalMoney, cardCurrency, rate).amountMinor;
        } else if (input.convertedTotalAmountMinor !== undefined) {
          nextTotalAmountMinor = BigInt(input.convertedTotalAmountMinor);
          nextExchangeRateId = null;
          const origUnits = 10n **
            BigInt(CurrencyRegistry.get(nextOriginalCurrency).minorUnits);
          const cardUnits = 10n **
            BigInt(CurrencyRegistry.get(cardCurrency).minorUnits);
          const scaled = divideBigIntRoundHalfUp(
            nextTotalAmountMinor * origUnits * 100_000_000n,
            originalMoney.amountMinor * cardUnits,
          );
          nextExchangeRate = ExchangeRate.of(
            nextOriginalCurrency,
            cardCurrency,
            scaled > 0n ? scaled : 1n,
          ).rateString;
        } else {
          const resolved = await this.currencyService.resolveRateInTx(
            tx,
            nextOriginalCurrency,
            cardCurrency,
            nextPurchaseDate,
          );
          nextExchangeRate = resolved.rate;
          nextExchangeRateId = resolved.id;
          nextTotalAmountMinor = convertMoney(
            originalMoney,
            cardCurrency,
            resolved.rate,
          ).amountMinor;
        }
      }

      if (nextTotalAmountMinor <= 0n) {
        throw new DomainInvariantError(
          "O valor convertido da compra deve ser positivo.",
          "NEGATIVE_OR_ZERO_AMOUNT",
        );
      }

      const nextDescription = input.description !== undefined
        ? input.description.trim()
        : purchase.description;
      const nextNotes = input.notes !== undefined
        ? input.notes
        : purchase.notes;

      const [updatedPurchase] = await tx.db
        .update(creditCardPurchases)
        .set({
          description: nextDescription,
          notes: nextNotes,
          purchaseDate: nextPurchaseDate,
          categoryId: nextCategoryId,
          subcategoryId: nextSubcategoryId,
          costCenterId: nextCostCenterId,
          totalAmountMinor: nextTotalAmountMinor,
          originalAmountMinor: originalMoney.amountMinor,
          originalCurrencyCode: nextOriginalCurrency,
          initialExchangeRate: nextExchangeRate,
          exchangeRateId: nextExchangeRateId,
          isInternational: nextIsInternational,
          updatedAt: new Date(),
        })
        .where(eq(creditCardPurchases.id, purchase.id))
        .returning();

      const installmentsCount = itemRows.length;
      const nextInstallmentAmounts =
        nextTotalAmountMinor !== purchase.totalAmountMinor
          ? InstallmentSplitter.splitMinor(
            nextTotalAmountMinor,
            installmentsCount,
          )
          : itemRows.map((r) => r.item.amountMinor);

      const updatedItems: (typeof creditCardInvoiceItems.$inferSelect)[] = [];
      for (let i = 0; i < itemRows.length; i++) {
        const row = itemRows[i].item;
        const installmentNo = row.installmentNo ?? i + 1;
        const totalInst = row.totalInstallments ?? installmentsCount;
        const itemDesc = totalInst > 1
          ? `${nextDescription} (${installmentNo}/${totalInst})`
          : nextDescription;
        const [updItem] = await tx.db
          .update(creditCardInvoiceItems)
          .set({
            description: itemDesc,
            amountMinor: nextInstallmentAmounts[i],
            categoryId: nextCategoryId,
            subcategoryId: nextSubcategoryId,
            costCenterId: nextCostCenterId,
            occurredDate: nextPurchaseDate,
            metadata: nextIsInternational
              ? {
                isInternational: true,
                originalAmountMinor: Number(originalMoney.amountMinor),
                originalCurrencyCode: nextOriginalCurrency,
                initialExchangeRate: nextExchangeRate,
              }
              : {},
            updatedAt: new Date(),
          })
          .where(eq(creditCardInvoiceItems.id, row.id))
          .returning();
        updatedItems.push(updItem);
      }

      const { today } = await this.getContextInfoInTx(tx, purchase.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [card.id],
        today,
      );
      const cardDto = toCreditCardDto(card, invMap.get(card.id) ?? [], today);

      await this.audit.log(tx, {
        contextId: purchase.contextId,
        action: "CREDIT_CARD_PURCHASE_UPDATED",
        entityType: "credit_card_purchase",
        entityId: purchase.id,
        beforeState: {
          description: purchase.description,
          totalAmountMinor: Number(purchase.totalAmountMinor),
          purchaseDate: purchase.purchaseDate,
        },
        afterState: {
          description: updatedPurchase.description,
          totalAmountMinor: Number(updatedPurchase.totalAmountMinor),
          purchaseDate: updatedPurchase.purchaseDate,
        },
      });

      return {
        purchase: toPurchaseDto(updatedPurchase),
        items: updatedItems.map((it) => toInvoiceItemDto(it)),
        card: cardDto,
      };
    });
  }

  async deletePurchase(
    organizationId: string,
    userId: string,
    purchaseId: string,
  ): Promise<DeleteCardPurchaseResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const purchase = await this.findPurchaseOrAuditAnomaly(
        tx,
        purchaseId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        purchase.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, purchase.contextId, true);

      const card = await this.findCardOrAuditAnomaly(
        tx,
        purchase.creditCardId,
        true,
      );

      const itemRows = await tx.db
        .select({
          item: creditCardInvoiceItems,
          invoiceStatus: creditCardInvoices.status,
        })
        .from(creditCardInvoiceItems)
        .innerJoin(
          creditCardInvoices,
          eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
        )
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.purchaseId, purchase.id),
          ),
        );

      if (itemRows.some((r) => r.invoiceStatus !== "OPEN")) {
        throw new DomainInvariantError(
          "Esta compra possui parcelas em fatura fechada, rolada ou paga e não pode ser excluída.",
          "INVOICE_NOT_OPEN_FOR_EDIT",
        );
      }

      const invoiceIds = Array.from(
        new Set(itemRows.map((r) => r.item.invoiceId)),
      );
      if (invoiceIds.length > 0) {
        const payRows = await tx.db
          .select({ id: creditCardPayments.id })
          .from(creditCardPayments)
          .where(
            and(
              eq(creditCardPayments.organizationId, tx.organizationId),
              inArray(creditCardPayments.invoiceId, invoiceIds),
              eq(creditCardPayments.status, "COMPLETED"),
            ),
          )
          .limit(1);
        if (payRows.length > 0) {
          throw new DomainInvariantError(
            "Já existe pagamento antecipado registrado na fatura desta compra. Estorne o pagamento antes de excluir.",
            "INVOICE_NOT_OPEN_FOR_EDIT",
          );
        }
      }

      await tx.db
        .delete(creditCardInvoiceItems)
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.purchaseId, purchase.id),
          ),
        );

      await tx.db
        .delete(creditCardPurchases)
        .where(
          and(
            eq(creditCardPurchases.id, purchase.id),
            eq(creditCardPurchases.organizationId, tx.organizationId),
          ),
        );

      const { today } = await this.getContextInfoInTx(tx, purchase.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [card.id],
        today,
      );
      const cardDto = toCreditCardDto(card, invMap.get(card.id) ?? [], today);

      await this.audit.log(tx, {
        contextId: purchase.contextId,
        action: "CREDIT_CARD_PURCHASE_DELETED",
        entityType: "credit_card_purchase",
        entityId: purchase.id,
        beforeState: {
          description: purchase.description,
          totalAmountMinor: Number(purchase.totalAmountMinor),
          purchaseDate: purchase.purchaseDate,
        },
      });

      return { deletedPurchaseId: purchaseId, card: cardDto };
    });
  }

  async refundPurchase(
    organizationId: string,
    userId: string,
    purchaseId: string,
    input: RefundCardPurchaseRequest,
  ): Promise<RefundCardPurchaseResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const purchase = await this.findPurchaseOrAuditAnomaly(
        tx,
        purchaseId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        purchase.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, purchase.contextId, true);

      if (purchase.status === "CANCELLED") {
        throw new DomainInvariantError("Esta compra já foi cancelada.");
      }

      const card = await this.findCardOrAuditAnomaly(
        tx,
        purchase.creditCardId,
        true,
      );

      const activeItems = await tx.db
        .select({
          item: creditCardInvoiceItems,
          invoiceStatus: creditCardInvoices.status,
        })
        .from(creditCardInvoiceItems)
        .innerJoin(
          creditCardInvoices,
          eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
        )
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.purchaseId, purchase.id),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
          ),
        );

      let alreadyRefundedMinor = 0n;
      for (const r of activeItems) {
        if (r.item.itemType === "REFUND" && r.item.amountMinor < 0n) {
          alreadyRefundedMinor += -r.item.amountMinor;
        }
      }

      const maxRefundableMinor = purchase.totalAmountMinor -
        alreadyRefundedMinor;
      if (maxRefundableMinor <= 0n) {
        throw new DomainInvariantError(
          "Esta compra já teve todo o seu valor estornado.",
        );
      }

      const refundMinor = BigInt(
        input.amountMinor ?? Number(maxRefundableMinor),
      );
      if (refundMinor > maxRefundableMinor) {
        throw new DomainInvariantError(
          "O valor do estorno não pode superar o saldo restante estornável da compra.",
        );
      }

      let cancelledOpenItemsCount = 0;
      let cancelledOpenMinor = 0n;
      const insertedRefundItems:
        (typeof creditCardInvoiceItems.$inferSelect)[] = [];

      const isFullRefund = alreadyRefundedMinor === 0n &&
        refundMinor === purchase.totalAmountMinor;
      if (isFullRefund) {
        const openItemIds: string[] = [];
        for (const r of activeItems) {
          if (
            r.invoiceStatus === "OPEN" &&
            r.item.itemType === "PURCHASE_INSTALLMENT"
          ) {
            openItemIds.push(r.item.id);
            cancelledOpenMinor += r.item.amountMinor;
          }
        }
        if (openItemIds.length > 0) {
          await tx.db
            .update(creditCardInvoiceItems)
            .set({ status: "CANCELLED", updatedAt: new Date() })
            .where(inArray(creditCardInvoiceItems.id, openItemIds));
          cancelledOpenItemsCount = openItemIds.length;
        }
      }

      const remainingRefundMinor = refundMinor - cancelledOpenMinor;
      if (remainingRefundMinor > 0n) {
        let targetInvoice: typeof creditCardInvoices.$inferSelect | null = null;
        if (input.targetInvoiceId) {
          targetInvoice = await this.creditRepo.findInvoiceByIdInTx(
            tx,
            input.targetInvoiceId,
            true,
          );
          if (!targetInvoice || targetInvoice.creditCardId !== card.id) {
            throw new ResourceNotFoundError(
              "Fatura de destino do estorno não encontrada.",
            );
          }
          if (targetInvoice.status !== "OPEN") {
            throw new DomainInvariantError(
              "O crédito de estorno só pode ser lançado em uma fatura ainda aberta.",
              "INVOICE_IMMUTABLE_STATE",
            );
          }
        } else {
          const suggested = suggestTargetInvoicePeriod(
            card.closingDay,
            card.dueDay,
            CivilDate.parse(input.refundDate),
          );
          for (let offset = 0; offset <= 24; offset++) {
            const p = addCalendarMonths(
              suggested.referenceYear,
              suggested.referenceMonth,
              offset,
            );
            const cand = await this.creditRepo.ensureInvoiceInTx(
              tx,
              card,
              p.referenceYear,
              p.referenceMonth,
            );
            if (cand.status === "OPEN") {
              targetInvoice = cand;
              break;
            }
          }
        }

        if (!targetInvoice) {
          throw new DomainInvariantError(
            "Nenhuma fatura aberta encontrada para lançar o estorno.",
            "INVOICE_IMMUTABLE_STATE",
          );
        }

        const [refItem] = await tx.db
          .insert(creditCardInvoiceItems)
          .values({
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            contextId: card.contextId,
            creditCardId: card.id,
            invoiceId: targetInvoice.id,
            purchaseId: purchase.id,
            itemType: "REFUND",
            description: `Estorno: ${purchase.description} (${input.reason})`,
            amountMinor: -remainingRefundMinor,
            currencyCode: purchase.currencyCode.trim(),
            categoryId: purchase.categoryId,
            subcategoryId: purchase.subcategoryId ?? null,
            costCenterId: purchase.costCenterId ?? null,
            occurredDate: input.refundDate,
            dreEligible: true,
            metadata: { reason: input.reason },
            status: "ACTIVE",
            createdByUserId: tx.userId,
          })
          .returning();
        insertedRefundItems.push(refItem);
      }

      let finalPurchase = purchase;
      if (isFullRefund && remainingRefundMinor === 0n) {
        const [upd] = await tx.db
          .update(creditCardPurchases)
          .set({
            status: "CANCELLED",
            cancelledAt: new Date(),
            cancelledByUserId: tx.userId,
            cancellationReason: input.reason,
            updatedAt: new Date(),
          })
          .where(eq(creditCardPurchases.id, purchase.id))
          .returning();
        finalPurchase = upd;
      }

      await this.audit.log(tx, {
        contextId: purchase.contextId,
        action: "CREDIT_CARD_PURCHASE_REFUNDED",
        entityType: "credit_card_purchase",
        entityId: purchase.id,
        afterState: {
          refundAmountMinor: Number(refundMinor),
          cancelledOpenItemsCount,
          creditedMinor: Number(remainingRefundMinor),
          reason: input.reason,
        },
      });

      const cardDto = await this.buildCardDtoInTx(tx, card);
      return {
        purchase: toPurchaseDto(finalPurchase),
        refundItems: insertedRefundItems.map((it) => toInvoiceItemDto(it)),
        cancelledOpenItemsCount,
        card: cardDto,
      };
    });
  }

  async listAnticipatableInstallments(
    organizationId: string,
    userId: string,
    purchaseId: string,
  ): Promise<AnticipatableInstallmentsResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const purchase = await this.findPurchaseOrAuditAnomaly(tx, purchaseId);
      await this.authz.requireContextPermission(
        tx,
        purchase.contextId,
        "card:read",
      );

      const { today } = await this.getContextInfoInTx(tx, purchase.contextId);
      const [rows, invMap] = await Promise.all([
        tx.db
          .select({
            item: creditCardInvoiceItems,
            invoice: creditCardInvoices,
          })
          .from(creditCardInvoiceItems)
          .innerJoin(
            creditCardInvoices,
            eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
          )
          .where(
            and(
              eq(creditCardInvoiceItems.organizationId, tx.organizationId),
              eq(creditCardInvoiceItems.purchaseId, purchase.id),
              eq(creditCardInvoiceItems.itemType, "PURCHASE_INSTALLMENT"),
              eq(creditCardInvoiceItems.status, "ACTIVE"),
              eq(creditCardInvoices.status, "OPEN"),
            ),
          )
          .orderBy(asc(creditCardInvoiceItems.installmentNo)),
        this.creditRepo.loadInvoiceSummariesForCardsInTx(
          tx,
          [purchase.creditCardId],
          today,
        ),
      ]);

      const availableTargetInvoices = (invMap.get(purchase.creditCardId) ?? [])
        .filter((inv) => inv.status === "OPEN");

      return {
        purchase: toPurchaseDto(purchase),
        installments: purchase.status === "ACTIVE"
          ? rows
            .filter((r) =>
              r.item.installmentNo !== null &&
              r.item.totalInstallments !== null
            )
            .map((r) => ({
              id: r.item.id,
              installmentNo: r.item.installmentNo!,
              totalInstallments: r.item.totalInstallments!,
              description: r.item.description,
              amountMinor: Number(r.item.amountMinor),
              currencyCode: r.item.currencyCode.trim(),
              invoiceId: r.invoice.id,
              invoiceReferenceYear: r.invoice.referenceYear,
              invoiceReferenceMonth: r.invoice.referenceMonth,
              invoiceReferenceYearMonth: formatReferenceYearMonth(
                r.invoice.referenceYear,
                r.invoice.referenceMonth,
              ),
              invoiceClosingDate: r.invoice.closingDate,
              invoiceDueDate: r.invoice.dueDate,
              invoiceStatus: r.invoice.status as InvoiceStatus,
            }))
          : [],
        availableTargetInvoices,
      };
    });
  }

  async anticipateInstallments(
    organizationId: string,
    userId: string,
    purchaseId: string,
    input: AnticipateCardInstallmentsRequest,
  ): Promise<AnticipateInstallmentsResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const purchase = await this.findPurchaseOrAuditAnomaly(
        tx,
        purchaseId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        purchase.contextId,
        "card:manage",
      );
      await this.getContextInfoInTx(tx, purchase.contextId, true);

      if (purchase.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas compras ativas permitem antecipação de parcelas.",
          "INSTALLMENT_NOT_ANTICIPATABLE",
        );
      }

      const card = await this.findCardOrAuditAnomaly(
        tx,
        purchase.creditCardId,
        true,
      );
      const targetInvoice = await this.creditRepo.findInvoiceByIdInTx(
        tx,
        input.targetInvoiceId,
        true,
      );
      if (!targetInvoice || targetInvoice.creditCardId !== card.id) {
        throw new ResourceNotFoundError(
          "Fatura de destino para antecipação não encontrada neste cartão.",
        );
      }
      if (targetInvoice.status !== "OPEN") {
        throw new DomainInvariantError(
          "A fatura de destino para antecipação deve estar aberta.",
          "INVOICE_IMMUTABLE_STATE",
        );
      }

      const uniqueNos = Array.from(new Set(input.installmentNos));
      const candidateRows = await tx.db
        .select({
          item: creditCardInvoiceItems,
          invoiceStatus: creditCardInvoices.status,
        })
        .from(creditCardInvoiceItems)
        .innerJoin(
          creditCardInvoices,
          eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
        )
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.purchaseId, purchase.id),
            eq(creditCardInvoiceItems.itemType, "PURCHASE_INSTALLMENT"),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
            inArray(creditCardInvoiceItems.installmentNo, uniqueNos),
          ),
        );

      if (candidateRows.length !== uniqueNos.length) {
        throw new DomainInvariantError(
          "Uma ou mais parcelas selecionadas não foram encontradas ou já foram canceladas.",
          "INSTALLMENT_NOT_ANTICIPATABLE",
        );
      }

      let nominalSum = 0n;
      for (const r of candidateRows) {
        if (r.invoiceStatus !== "OPEN") {
          throw new DomainInvariantError(
            `A parcela ${r.item.installmentNo}/${r.item.totalInstallments} pertence a uma fatura já fechada ou paga e não pode ser antecipada.`,
            "INSTALLMENT_NOT_ANTICIPATABLE",
          );
        }
        if (r.item.invoiceId === targetInvoice.id) {
          throw new DomainInvariantError(
            `A parcela ${r.item.installmentNo}/${r.item.totalInstallments} já está alocada na fatura selecionada.`,
            "INSTALLMENT_NOT_ANTICIPATABLE",
          );
        }
        nominalSum += r.item.amountMinor;
      }

      const discountMinor = BigInt(input.discountMinor ?? 0);
      if (discountMinor >= nominalSum) {
        throw new DomainInvariantError(
          "O desconto por antecipação deve ser menor que o valor nominal das parcelas antecipadas.",
        );
      }

      const movedIds = candidateRows.map((r) => r.item.id);
      const movedItems = await tx.db
        .update(creditCardInvoiceItems)
        .set({
          invoiceId: targetInvoice.id,
          updatedAt: new Date(),
        })
        .where(inArray(creditCardInvoiceItems.id, movedIds))
        .returning();

      let discountItemRow: typeof creditCardInvoiceItems.$inferSelect | null =
        null;
      if (discountMinor > 0n) {
        const { today } = await this.getContextInfoInTx(tx, card.contextId);
        const [insertedDiscount] = await tx.db
          .insert(creditCardInvoiceItems)
          .values({
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            contextId: card.contextId,
            creditCardId: card.id,
            invoiceId: targetInvoice.id,
            purchaseId: purchase.id,
            itemType: "ANTICIPATION_DISCOUNT",
            description: `Desconto por antecipação: ${purchase.description}`,
            amountMinor: -discountMinor,
            currencyCode: purchase.currencyCode.trim(),
            categoryId: purchase.categoryId,
            subcategoryId: purchase.subcategoryId ?? null,
            costCenterId: purchase.costCenterId ?? null,
            occurredDate: today,
            dreEligible: true,
            metadata: {
              anticipatedInstallments: uniqueNos,
              notes: input.notes ?? null,
            },
            status: "ACTIVE",
            createdByUserId: tx.userId,
          })
          .returning();
        discountItemRow = insertedDiscount;
      }

      const { today } = await this.getContextInfoInTx(tx, card.contextId);
      const invMap = await this.creditRepo.loadInvoiceSummariesForCardsInTx(
        tx,
        [card.id],
        today,
      );
      const allInvoices = invMap.get(card.id) ?? [];
      const updatedTargetSummary = allInvoices.find((i) =>
        i.id === targetInvoice.id
      )!;
      const cardDto = toCreditCardDto(card, allInvoices, today);

      await this.audit.log(tx, {
        contextId: card.contextId,
        action: "CREDIT_CARD_INSTALLMENTS_ANTICIPATED",
        entityType: "credit_card_purchase",
        entityId: purchase.id,
        afterState: {
          installmentNos: uniqueNos,
          targetInvoiceId: targetInvoice.id,
          discountMinor: Number(discountMinor),
        },
      });

      return {
        movedItems: movedItems.map((it) => toInvoiceItemDto(it)),
        discountItem: discountItemRow
          ? toInvoiceItemDto(discountItemRow)
          : null,
        targetInvoice: updatedTargetSummary,
        card: cardDto,
      };
    });
  }
}
