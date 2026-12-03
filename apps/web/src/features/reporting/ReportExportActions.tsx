import { useState } from "react";
import { Download, Printer } from "lucide-react";
import type {
  ExportReportFilters,
  PrintReportSnapshotDto,
  ReportExportType,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { reportingApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { PrintReportLayout } from "./PrintReportLayout.tsx";
import { triggerTextFileDownload } from "./reportingHelpers.ts";

export interface ReportExportActionsProps {
  reportType: ReportExportType;
  filters: ExportReportFilters;
  contextIds: string[];
  csvLabel?: string;
  pdfLabel?: string;
}

export function ReportExportActions({
  reportType,
  filters,
  contextIds,
  csvLabel = "Exportar CSV",
  pdfLabel = "Imprimir / PDF",
}: ReportExportActionsProps) {
  const { hasPermission, hasOrgPermission } = useAuth();
  const { pushToast } = useToast();
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printSnapshot, setPrintSnapshot] =
    useState<PrintReportSnapshotDto | null>(null);

  const canExport = contextIds.length > 0
    ? contextIds.every((id) => hasPermission(id, "report:export"))
    : hasOrgPermission("report:export");

  if (!canExport) {
    return null;
  }

  async function handleExportCsv() {
    setExportingCsv(true);
    try {
      const { content, filename } = await reportingApi.exportCsv({
        reportType,
        filters,
      });
      const fallbackSlug = reportType.toLowerCase().replaceAll("_", "-");
      triggerTextFileDownload(
        content,
        filename ?? `relatorio-${fallbackSlug}.csv`,
      );
      pushToast({
        tone: "success",
        message: "Arquivo CSV exportado no padrão brasileiro (ponto e vírgula).",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setExportingCsv(false);
    }
  }

  async function handleOpenPdfSnapshot() {
    setExportingPdf(true);
    try {
      const { data } = await reportingApi.createPdfSnapshot({
        reportType,
        filters,
      });
      setPrintSnapshot(data);
      window.setTimeout(() => {
        try {
          window.print?.();
        } catch {
          // Ambiente sem diálogo nativo de impressão
        }
      }, 60);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <>
      <div
        data-no-print="true"
        className="inline-flex flex-wrap items-center gap-2"
      >
        <Button
          variant="secondary"
          size="sm"
          loading={exportingCsv}
          iconLeft={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
          onClick={() => void handleExportCsv()}
        >
          {csvLabel}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={exportingPdf}
          iconLeft={<Printer className="w-3.5 h-3.5" aria-hidden="true" />}
          onClick={() => void handleOpenPdfSnapshot()}
        >
          {pdfLabel}
        </Button>
      </div>

      <PrintReportLayout
        snapshot={printSnapshot}
        onClose={() => setPrintSnapshot(null)}
      />
    </>
  );
}
