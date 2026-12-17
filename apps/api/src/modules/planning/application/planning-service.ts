import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type { UnitOfWork } from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import type { CreditCardProjectionPort } from "../../credit/application/credit-ports.ts";
import type { CurrencyService } from "../../currency/application/currency-service.ts";
import { AnnualCycleService } from "./annual-cycle-service.ts";
import { ClosedCycleGuard } from "./closed-cycle-guard.ts";
import { CommitmentService } from "./commitment-service.ts";
import { OperationalWindowService } from "./operational-window-job.ts";
import { RecurrenceReconciliationService } from "./recurrence-reconciliation-service.ts";
import { RecurrenceService } from "./recurrence-service.ts";
import { RevenueIndexationService } from "./revenue-indexation-service.ts";
import { SimulationService } from "./simulation-service.ts";

/**
 * Unified facade composing all Stage 3 & Stage 8 Planning application services
 * (Recurrences, Revenue Indexation, Operational Window, Annual Cycles,
 * Limited Commitments, Projections & What-If Simulations, and ClosedCycleGuard).
 */
export class PlanningService {
  readonly closedCycleGuard: ClosedCycleGuard;
  readonly revenueIndexations: RevenueIndexationService;
  readonly recurrences: RecurrenceService;
  readonly reconciliation: RecurrenceReconciliationService;
  readonly annualCycles: AnnualCycleService;
  readonly commitments: CommitmentService;
  readonly simulations: SimulationService;
  readonly operationalWindow: OperationalWindowService;

  constructor(deps: {
    uow: UnitOfWork;
    authz: AuthorizationService;
    audit: AuditService;
    currencyService: CurrencyService;
    creditCardProjectionPort?: CreditCardProjectionPort;
    clock?: ClockPort;
  }) {
    const clock = deps.clock ?? new SystemClock();
    this.closedCycleGuard = new ClosedCycleGuard(deps.authz, deps.audit);
    this.revenueIndexations = new RevenueIndexationService(
      deps.uow,
      deps.authz,
      deps.audit,
      deps.currencyService,
      this.closedCycleGuard,
      clock,
    );
    deps.currencyService.setRevenueIndexationPort(this.revenueIndexations);
    this.recurrences = new RecurrenceService(
      deps.uow,
      deps.authz,
      deps.audit,
      this.closedCycleGuard,
      clock,
      this.revenueIndexations,
    );
    this.reconciliation = new RecurrenceReconciliationService(
      deps.uow,
      deps.authz,
      deps.audit,
      this.recurrences,
      clock,
    );
    this.annualCycles = new AnnualCycleService(
      deps.uow,
      deps.authz,
      deps.audit,
      this.recurrences,
      clock,
      this.revenueIndexations,
    );
    this.commitments = new CommitmentService(
      deps.uow,
      deps.authz,
      deps.audit,
      deps.currencyService,
      this.closedCycleGuard,
      clock,
      this.revenueIndexations,
    );
    this.simulations = new SimulationService(
      deps.uow,
      deps.authz,
      deps.audit,
      deps.currencyService,
      this.recurrences,
      this.closedCycleGuard,
      deps.creditCardProjectionPort,
      clock,
      this.revenueIndexations,
    );
    this.operationalWindow = new OperationalWindowService(
      deps.uow,
      deps.authz,
      deps.audit,
      clock,
    );
  }
}
