import React, {useState,useEffect} from "react";
import {createRoot} from "react-dom/client";
import "@/styles/index.css";
import {AuthProvider} from "@/app/providers/AuthProvider.tsx";
import {FinanceWorkspaceProvider,useFinanceWorkspace} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import {ThemeProvider} from "@/app/providers/ThemeProvider.tsx";
import {ToastProvider,useToast} from "@/app/providers/ToastProvider.tsx";
import {UiScaleProvider,useUiScale} from "@/app/providers/UiScaleProvider.tsx";
import {RouterProvider} from "@/app/router.tsx";
import {AppShell} from "@/shared/layout/AppShell.tsx";
import {QuickEntryDrawer} from "@/features/ledger/QuickEntryDrawer.tsx";
import {EntryDetailDrawer} from "@/features/ledger/EntryDetailDrawer.tsx";
import {EditEntryModal} from "@/features/ledger/EditEntryModal.tsx";
import {RecurrenceRuleDrawer} from "@/features/planning/RecurrenceRuleDrawer.tsx";
import {CommitmentDrawer} from "@/features/planning/CommitmentDrawer.tsx";
import {CardPurchaseDrawer} from "@/features/cards/CardPurchaseDrawer.tsx";
import {PayInvoiceDrawer} from "@/features/cards/PayInvoiceDrawer.tsx";
import {CategoryFormDrawer} from "@/features/settings/CategoryFormDrawer.tsx";
import {ReserveRedemptionDrawer} from "@/features/reserves/ReserveRedemptionDrawer.tsx";
import {PrintReportLayout} from "@/features/reporting/PrintReportLayout.tsx";
import {InlineAccountCreateModal} from "@/shared/ui/InlineAccountCreateModal.tsx";
import {InlineCategoryCreatePopover} from "@/shared/ui/InlineCategoryCreatePopover.tsx";
import {InlinePaymentMethodModal} from "@/shared/ui/InlinePaymentMethodModal.tsx";
import {Drawer} from "@/shared/ui/Drawer.tsx";
import {Modal} from "@/shared/ui/Modal.tsx";
const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const ACC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAT_ID = "11111111-1111-4111-8111-111111111111";
const ENTRY_ID = "33333333-3333-4333-8333-333333333333";

function ok(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      data,
      pagination: {
        page: 1,
        pageSize: 50,
        totalItems: Array.isArray(data) ? data.length : 1,
        totalPages: 1,
      },
      meta: { requestId: "req_task016_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_MAIN: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Família Rocha",
  contextType: "FAMILY",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_MAIN: FinancialAccountDto = {
  id: ACC_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Conta Corrente Itaú",
  institution: "Itaú",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 100_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 250_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function mockBaseWorkspace(url: string): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task016",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Rocha Holdings",
        slug: "rocha-holdings",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
    });
  }
  if (url.includes("/auth/me")) {
    return ok({
      user: {
        id: USER_ID,
        email: "maria@empresa.com.br",
        fullName: "Maria Oliveira",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
        mustChangePassword: false,
        singleKeyShortcutsEnabled: true,
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Rocha Holdings",
        slug: "rocha-holdings",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
      organizations: [
        {
          id: ORG_ID,
          name: "Rocha Holdings",
          slug: "rocha-holdings",
          baseCurrencyCode: "BRL",
          defaultTimezone: "America/Sao_Paulo",
          committedHorizonMode: "END_OF_MONTH",
          status: "ACTIVE",
          role: "OWNER",
        },
      ],
      contextPermissions: {
        [CTX_ID]: [
          "context:read",
          "account:read",
          "account:create",
          "account:reconcile",
          "entry:read",
          "entry:create",
          "entry:update",
          "entry:settle",
          "entry:cancel",
          "entry:reverse",
          "entry:attach",
          "category:read",
          "category:create",
          "recurrence:read",
          "cycle:read",
          "cycle:close",
          "reserve:read",
          "card:read",
          "report:read",
        ],
      },
    });
  }
  if (url.includes("/currencies")) {
    return ok([
      {
        code: "BRL",
        name: "Real Brasileiro",
        symbol: "R$",
        decimals: 2,
        isActive: true,
      },
    ]);
  }
  if (url.includes("/contexts") && url.includes("/accounts")) {
    return ok([ACCOUNT_MAIN]);
  }
  if (url.includes("/contexts") && url.includes("/categories")) {
    return ok([]);
  }
  if (url.includes("/contexts") && url.includes("/cost-centers")) {
    return ok([]);
  }
  if (url.endsWith("/contexts") || url.includes("/contexts?")) {
    return ok([CONTEXT_MAIN]);
  }
  if (url.includes("/payment-methods")) {
    return ok([]);
  }
  if (url.includes("/recovery-codes/status")) {
    return ok({
      remainingCount: 6,
      totalCount: 6,
      lastGeneratedAt: "2026-01-01T10:00:00.000Z",
    });
  }
  return null;
}

    const entry: FinancialEntryDto = {
      id: ENTRY_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      entryKind: "EXPENSE",
      originType: "MANUAL",
      amountMode: "FIXED",
      description: "Energia Elétrica",
      isDescriptionAutoDerived: false,
      categoryId: CAT_ID,
      categoryName: "Moradia",
      subcategoryId: null,
      subcategoryName: null,
      costCenterId: null,
      currencyCode: "BRL",
      plannedAmountMinor: 25_000,
      settledAmountMinor: 0,
      remainingAmountMinor: 25_000,
      competenceDate: "2026-04-01",
      dueDate: "2026-04-20",
      lastSettlementDate: null,
      expectedAccountId: ACC_ID,
      expectedPaymentMethodId: null,
      expectedPaymentMethodName: null,
      lastSettledAccountId: null,
      settledAccountIds: [],
      lastSettledPaymentMethodId: null,
      lastSettledPaymentMethodName: null,
      paymentMethodId: null,
      paymentMethodName: null,
      status: "PENDING",
      effectiveStatus: "PENDING",
      dreEligible: true,
      recurrenceRuleId: null,
      isRecurrenceOverride: false,
      commitmentId: null,
      commitmentInstallmentNo: null,
      annualCycleId: null,
      notes: null,
      closedCycleOverrideReason: null,
      cancelledAt: null,
      cancellationReason: null,
      indexation: null,
      createdByUserId: USER_ID,
      createdAt: "2026-04-01T10:00:00.000Z",
      updatedAt: "2026-04-01T10:00:00.000Z",
    };    const printSnapshot: PrintReportSnapshotDto = {
      reportType: "CASH_FLOW_REALIZED",
      title: "Fluxo de Caixa Realizado",
      organizationName: "Rocha Holdings",
      contextNames: ["Família"],
      periodLabel: "2026",
      currencyCode: "BRL",
      generatedAt: "2026-04-10T12:00:00.000Z",
      generatedByName: "Maria Oliveira",
      payload: {
        organizationId: ORG_ID,
        contextIds: [CTX_ID],
        currencyCode: "BRL",
        groupBy: "MONTH",
        from: "2026-01-01",
        to: "2026-01-31",
        openingBalanceMinor: 1000,
        totalInflowsMinor: 500,
        totalOutflowsMinor: 200,
        netCashGenerationMinor: 300,
        closingBalanceMinor: 1300,
        eliminatedTransfersMinor: 0,
        periods: [],
        appliedRates: [],
        missingExchangeRates: [],
        warnings: [],
      },
    };

const card:any={id:CAT_ID,organizationId:ORG_ID,contextId:CTX_ID,name:"Cartão de teste",issuer:"Banco sintético",holderName:"Pessoa de teste",lastFourDigits:"1234",currencyCode:"BRL",creditLimitMinor:200000,usedLimitMinor:10000,availableLimitMinor:190000,isLimitExceeded:false,closingDay:20,dueDay:5,defaultPaymentAccountId:ACC_ID,status:"ACTIVE",defaultMonthlyInterestRate:"10.000000",defaultFineRate:"2.000000",defaultIofDailyRate:"0.008200",defaultIofAdditionalRate:"0.380000"};
const invoice:any={id:ENTRY_ID,contextId:CTX_ID,creditCardId:CAT_ID,currencyCode:"BRL",status:"CLOSED",referenceMonth:"2026-12",periodStart:"2026-11-21",periodEnd:"2026-12-20",closingDate:"2026-12-20",dueDate:"2027-01-05",totalAmountMinor:10000,paidAmountMinor:0,remainingAmountMinor:10000,creditsAmountMinor:0,itemsAmountMinor:10000};
const reserve:any={id:CAT_ID,contextId:CTX_ID,name:"Reserva sintética",currencyCode:"BRL",targetAmountMinor:100000,accumulatedBalanceMinor:50000,status:"ACTIVE",linkedAccountId:null};
const category:any={id:CAT_ID,contextId:CTX_ID,name:"Moradia",nature:"EXPENSE",parentId:null,isActive:true,dreClassification:"OPERATIONAL_VARIABLE",allowMultipleMonthlyEntries:true};
const nativeFetch=window.fetch;
window.fetch=async(input,init)=>{
 const url=String(input);
 if(!url.includes('/api/'))return nativeFetch(input,init);
 if(url.includes('classification-prefill')) return ok({suggestedAccountId:null,suggestedPaymentMethodId:null,openPrediction:null,recentSettlements:[]});
 if(url.includes('attachments'))return ok([]);
 if(url.includes('invoices'))return ok([]);
 return mockBaseWorkspace(url)??ok([]);
};
window.addEventListener('error',e=>{(window as any).qaErrors??=[];(window as any).qaErrors.push(e.message)});
function Stage(){
 const [scenario,setScenario]=useState('none');
 const [child,setChild]=useState(false);
 const ws=useFinanceWorkspace();const scale=useUiScale();const {pushToast}=useToast();
 const close=()=>{setScenario('none');(window as any).qaClosed=true};
 useEffect(()=>{(window as any).qaShow=(s,p)=>{ws.closeQuickEntry();setChild(false);setScenario(s);scale.setPreset(p);(window as any).qaClosed=false;if(s==='QuickEntryDrawer')ws.openQuickEntry();};(window as any).qaToast=()=>pushToast({tone:'success',title:'Registro de teste salvo',description:'Aviso sintético para verificar os botões.'});(window as any).qaReady=!!ws.activeContext},[ws,scale,pushToast]);
 const common={open:true,onClose:close,onSuccess:close};
 const options:any={
 RecurrenceRuleDrawer:<RecurrenceRuleDrawer {...common} context={CONTEXT_MAIN} categories={[category]} accounts={[ACCOUNT_MAIN]} editingRule={null}/>,
 CommitmentDrawer:<CommitmentDrawer {...common} context={CONTEXT_MAIN} categories={[category]} accounts={[ACCOUNT_MAIN]}/>,
 CardPurchaseDrawer:<CardPurchaseDrawer {...common} cards={[card]} categories={[category]} currencies={[]} canManageCards/>,
 PayInvoiceDrawer:<PayInvoiceDrawer {...common} card={card} invoice={invoice} accounts={[ACCOUNT_MAIN]}/>,
 CategoryFormDrawer:<CategoryFormDrawer open contextId={CTX_ID} contextName="Família sintética" mode={{kind:'CREATE_ROOT',defaultNature:'EXPENSE'}} allCategories={[]} onClose={close} onSaved={close}/>,
 ReserveRedemptionDrawer:<ReserveRedemptionDrawer reserve={reserve} accounts={[ACCOUNT_MAIN]} categories={[category]} onClose={close} onSuccess={close}/>,
 EntryDetailDrawer:<EntryDetailDrawer entry={entry} categories={[category]} accounts={[ACCOUNT_MAIN]} canSettle canReverse canCancel canAttach onClose={close} onRequestSettle={()=>{}} onRequestReverse={()=>{}} onRequestCancel={()=>{}} onRequestDelete={()=>{}} onRequestEdit={()=>{}}/>,
 EditEntryModal:<EditEntryModal entry={entry} categories={[category]} accounts={[ACCOUNT_MAIN]} onClose={close} onSuccess={close}/>,
 InlineCategoryCreatePopover:<InlineCategoryCreatePopover open contextId={CTX_ID} contextName="Família sintética" nature="EXPENSE" onClose={close} onCreated={close}/>,
 InlineAccountCreateModal:<InlineAccountCreateModal open contextId={CTX_ID} contextName="Família sintética" onClose={close} onCreated={close}/>,
 InlinePaymentMethodModal:<InlinePaymentMethodModal open accountId={ACC_ID} accountName="Conta sintética" onClose={close} onCreated={close}/>,
 PrintReportLayout:<PrintReportLayout snapshot={printSnapshot} onClose={close}/>,
 Nested:<><Drawer open title="Painel pai de teste" onClose={close} footer={<button onClick={()=>setChild(true)}>Abrir confirmação filha</button>}><input aria-label="Dado preservado" defaultValue="valor de teste"/></Drawer><Modal open={child} title="Confirmação filha de teste" onClose={()=>setChild(false)} footer={<button onClick={()=>setChild(false)}>Voltar</button>}>Confirmar ação de teste</Modal></>
 };
 return <><AppShell><div style={{minHeight:1800}}>Conteúdo sintético para teste de altura</div></AppShell><QuickEntryDrawer/><React.Fragment key={scenario}>{options[scenario]??null}</React.Fragment></>;
}
createRoot(document.getElementById('root')!).render(<UiScaleProvider><ThemeProvider><ToastProvider><RouterProvider><AuthProvider><FinanceWorkspaceProvider><Stage/></FinanceWorkspaceProvider></AuthProvider></RouterProvider></ToastProvider></ThemeProvider></UiScaleProvider>);
