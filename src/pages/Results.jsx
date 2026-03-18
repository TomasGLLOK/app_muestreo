import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown, FileText } from "lucide-react";
import { jsPDF } from "jspdf";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { createPageUrl } from "@/utils";
import { listSamplingRequests } from "@/api/services/sampling-requests";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/components/LanguageContext";
import { useTranslations } from "@/components/translations";

function statusLabel(status, t, language) {
  if (status === "pending_sampler") {
    return language === "es" ? "Pendiente de confirmación" : "Pending confirmation";
  }
  return (
    {
      draft: t.draft,
      assigned: t.assigned,
      in_progress: t.inProgress,
      completed: t.completed,
      with_incidents: t.withIncidents,
    }[status] || status
  );
}

const PDF = {
  pageWidth: 210,
  marginX: 14,
  top: 14,
  headerHeight: 24,
  lineHeight: 6,
  labelX: 18,
  valueX: 72,
  bottomSafeY: 280,
};

function drawHeader(doc, request, language) {
  const title = language === "es" ? "Resultado de Muestreo" : "Sampling Result";
  const subtitle = `${language === "es" ? "Solicitud" : "Request"}: ${request.request_number || request.id}`;

  doc.setFillColor(16, 185, 129);
  doc.rect(0, 0, PDF.pageWidth, PDF.headerHeight + 6, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(title, PDF.marginX, PDF.top + 8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(subtitle, PDF.marginX, PDF.top + 15);
  doc.setTextColor(31, 41, 55);
  return PDF.top + PDF.headerHeight + 8;
}

function drawFooter(doc, language, page, totalPages) {
  const footer = `${language === "es" ? "AgroSampling · Página" : "AgroSampling · Page"} ${page}/${totalPages}`;
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(footer, PDF.pageWidth - PDF.marginX, 292, { align: "right" });
}

function ensureSpace(doc, y, requiredHeight, request, language) {
  if (y + requiredHeight <= PDF.bottomSafeY) return y;
  doc.addPage();
  return drawHeader(doc, request, language);
}

function drawSectionTitle(doc, title, y, request, language) {
  y = ensureSpace(doc, y, 12, request, language);
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(PDF.marginX, y - 5, PDF.pageWidth - PDF.marginX * 2, 9, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(title, PDF.marginX + 3, y + 1);
  return y + 8;
}

function drawRow(doc, label, value, y, request, language) {
  const valueLines = doc.splitTextToSize(String(value ?? "-"), 130);
  const rowHeight = Math.max(PDF.lineHeight + 1, valueLines.length * (PDF.lineHeight - 1) + 2);
  y = ensureSpace(doc, y, rowHeight + 2, request, language);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(label, PDF.labelX, y);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  doc.text(valueLines, PDF.valueX, y);
  return y + rowHeight;
}

function exportRequestPdf(request, language) {
  const doc = new jsPDF();
  let y = drawHeader(doc, request, language);

  y = drawSectionTitle(doc, language === "es" ? "Datos de la solicitud" : "Request data", y, request, language);
  y = drawRow(doc, language === "es" ? "ID interno" : "Internal ID", request.id || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Código de solicitud" : "Request code", request.request_number || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Estado" : "Status", request.status || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Prioridad" : "Priority", request.priority || "-", y, request, language);
  y = drawRow(doc, "CSG", request.csg_code || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Productor" : "Producer", request.producer_name || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Huerto" : "Orchard", request.orchard_name || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Zona" : "Zone", request.zone || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Región" : "Region", request.region || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "País" : "Country", request.country || "-", y, request, language);
  y = drawRow(doc, "Latitud", request.latitude ?? "-", y, request, language);
  y = drawRow(doc, "Longitud", request.longitude ?? "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Especie" : "Species", request.species_name || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Variedad" : "Variety", request.variety_name || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Muestreador asignado" : "Assigned sampler", request.sampler_name || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Fecha programada" : "Scheduled date", request.scheduled_date || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Hora programada" : "Scheduled time", request.scheduled_time || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Método de muestreo" : "Sampling method", request.sample_type || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Tipo de muestreo" : "Sampling type", request.sampling_service_type || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Etapa del muestreo" : "Sampling stage", request.sampling_stage || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Detalle etapa del muestreo" : "Sampling stage detail", request.sampling_stage_other || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Tipo de muestra" : "Sample type", request.sample_kind || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Sistema productivo" : "Production system", request.production_type || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Patrón de muestreo" : "Sampling pattern", request.sampling_pattern || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Notas" : "Notes", request.notes || "-", y, request, language);

  y += 3;
  y = drawSectionTitle(doc, language === "es" ? "Formulario de ejecución" : "Execution form", y, request, language);
  y = drawRow(doc, language === "es" ? "Estado de terreno" : "Field condition", request.execution_field_condition || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Existe erosión" : "Erosion", request.execution_has_erosion || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Etapa fenológica" : "Phenological stage", request.execution_phenological_stage || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Clima reciente" : "Recent weather", request.execution_recent_weather || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Riego" : "Irrigation", request.execution_irrigation || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Riesgo deriva" : "Drift risk", request.execution_drift_risk || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Residuos/envases visibles" : "Visible residues", request.execution_visible_residues || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Cierre perimetral" : "Perimeter closure", request.execution_perimeter_closure || "-", y, request, language);
  y = drawRow(doc, language === "es" ? "N° de muestras" : "Sample count", request.execution_sample_count ?? "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Litros o Kg" : "Liters or Kg", request.execution_sample_quantity ?? "-", y, request, language);
  y = drawRow(doc, language === "es" ? "Temperatura (°C)" : "Temperature (°C)", request.execution_temperature_c ?? "-", y, request, language);
  y = drawRow(
    doc,
    language === "es" ? "Tipo de contenedor" : "Container type",
    request.execution_container_type === "Otro"
      ? `${request.execution_container_type} (${request.execution_container_type_other || "-"})`
      : request.execution_container_type || "-",
    y,
    request,
    language
  );
  drawRow(
    doc,
    language === "es" ? "Entrega de muestra" : "Sample delivery",
    request.execution_sample_delivery === "Otro"
      ? `${request.execution_sample_delivery} (${request.execution_sample_delivery_other || "-"})`
      : request.execution_sample_delivery || "-",
    y,
    request,
    language
  );

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    drawFooter(doc, language, page, totalPages);
  }

  const fileCode = (request.request_number || request.id || "resultado").replace(/[^a-zA-Z0-9_-]/g, "_");
  doc.save(`resultado_${fileCode}.pdf`);
}

export default function Results() {
  const { language } = useLanguage();
  const t = useTranslations(language);
  const [searchParams, setSearchParams] = useSearchParams();
  const [csgFilter, setCsgFilter] = useState(() => searchParams.get("csg") || "");
  const [regionFilter, setRegionFilter] = useState(() => searchParams.get("region") || "all");
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") || "all");
  const [dateFrom, setDateFrom] = useState(() => searchParams.get("from") || "");
  const [dateTo, setDateTo] = useState(() => searchParams.get("to") || "");

  useEffect(() => {
    const nextCsg = searchParams.get("csg") || "";
    const nextRegion = searchParams.get("region") || "all";
    const nextStatus = searchParams.get("status") || "all";
    const nextFrom = searchParams.get("from") || "";
    const nextTo = searchParams.get("to") || "";

    if (nextCsg !== csgFilter) setCsgFilter(nextCsg);
    if (nextRegion !== regionFilter) setRegionFilter(nextRegion);
    if (nextStatus !== statusFilter) setStatusFilter(nextStatus);
    if (nextFrom !== dateFrom) setDateFrom(nextFrom);
    if (nextTo !== dateTo) setDateTo(nextTo);
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (csgFilter.trim()) nextParams.set("csg", csgFilter.trim());
    if (regionFilter !== "all") nextParams.set("region", regionFilter);
    if (statusFilter !== "all") nextParams.set("status", statusFilter);
    if (dateFrom) nextParams.set("from", dateFrom);
    if (dateTo) nextParams.set("to", dateTo);
    setSearchParams(nextParams, { replace: true });
  }, [csgFilter, regionFilter, statusFilter, dateFrom, dateTo, setSearchParams]);

  const { data: requests = [], isLoading, isError } = useQuery({
    queryKey: ["sampling-requests", "results-page"],
    queryFn: listSamplingRequests,
  });

  const rows = useMemo(
    () =>
      [...requests].sort((a, b) => {
        const aDate = `${a.scheduled_date || ""}T${a.scheduled_time || "00:00"}`;
        const bDate = `${b.scheduled_date || ""}T${b.scheduled_time || "00:00"}`;
        return new Date(bDate).getTime() - new Date(aDate).getTime();
      }),
    [requests]
  );

  const regionOptions = useMemo(() => {
    const unique = new Set(rows.map((item) => (item.region || "").trim()).filter(Boolean));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((item) => {
      const requestDate = (item.scheduled_date || "").trim();
      const csg = (item.csg_code || "").toLowerCase();
      const region = (item.region || "").trim();
      const status = item.status || "";

      if (csgFilter.trim() && !csg.includes(csgFilter.trim().toLowerCase())) {
        return false;
      }
      if (regionFilter !== "all" && region !== regionFilter) {
        return false;
      }
      if (statusFilter !== "all" && status !== statusFilter) {
        return false;
      }
      if (dateFrom && requestDate && requestDate < dateFrom) {
        return false;
      }
      if (dateTo && requestDate && requestDate > dateTo) {
        return false;
      }
      if ((dateFrom || dateTo) && !requestDate) {
        return false;
      }
      return true;
    });
  }, [rows, csgFilter, regionFilter, statusFilter, dateFrom, dateTo]);

  const clearFilters = () => {
    setCsgFilter("");
    setRegionFilter("all");
    setStatusFilter("all");
    setDateFrom("");
    setDateTo("");
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{t.resultsTitle}</h1>
        <p className="text-slate-500 mt-1">{t.resultsSubtitle}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-emerald-600" />
            {t.resultsTableTitle}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3 mb-5 overflow-x-hidden">
            <div className="min-w-0">
              <Label>{t.csgCode}</Label>
              <Input
                className="mt-1.5 w-full"
                placeholder={language === "es" ? "Buscar CSG..." : "Search CSG..."}
                value={csgFilter}
                onChange={(e) => setCsgFilter(e.target.value)}
              />
            </div>
            <div className="min-w-0">
              <Label>{language === "es" ? "Estado / Región" : "State / Region"}</Label>
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className="mt-1.5 w-full">
                  <SelectValue placeholder={t.region} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{language === "es" ? "Todas" : "All"}</SelectItem>
                  {regionOptions.map((region) => (
                    <SelectItem key={region} value={region}>
                      {region}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0">
              <Label>{t.status}</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="mt-1.5 w-full">
                  <SelectValue placeholder={t.status} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{language === "es" ? "Todos" : "All"}</SelectItem>
                  <SelectItem value="draft">{t.draft}</SelectItem>
                  <SelectItem value="pending_sampler">{language === "es" ? "Pendiente de confirmación" : "Pending confirmation"}</SelectItem>
                  <SelectItem value="assigned">{t.assigned}</SelectItem>
                  <SelectItem value="in_progress">{t.inProgress}</SelectItem>
                  <SelectItem value="completed">{t.completed}</SelectItem>
                  <SelectItem value="with_incidents">{t.withIncidents}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0">
              <Label>{language === "es" ? "Fecha desde" : "Date from"}</Label>
              <Input
                className="mt-1.5 w-full"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div className="min-w-0">
              <Label>{language === "es" ? "Fecha hasta" : "Date to"}</Label>
              <Input
                className="mt-1.5 w-full"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
            <div className="min-w-0">
              <Label className="opacity-0">{t.clearFilters}</Label>
              <Button variant="outline" className="mt-1.5 w-full" onClick={clearFilters}>
                {t.clearFilters}
              </Button>
            </div>
          </div>

          {isLoading ? (
            <p className="text-slate-500">{language === "es" ? "Cargando solicitudes..." : "Loading requests..."}</p>
          ) : isError ? (
            <p className="text-red-600">{language === "es" ? "No fue posible cargar solicitudes." : "Could not load requests."}</p>
          ) : filteredRows.length === 0 ? (
            <p className="text-slate-500">{t.noRequests}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-slate-500">
                    <th className="py-3 pr-4">{t.requestNumber}</th>
                    <th className="py-3 pr-4">{t.csgCode}</th>
                    <th className="py-3 pr-4">{t.orchard}</th>
                    <th className="py-3 pr-4">{t.scheduledDate}</th>
                    <th className="py-3 pr-4">{t.status}</th>
                    <th className="py-3 pr-0">{t.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((request) => (
                    <tr key={request.id} className="border-b last:border-0">
                      <td className="py-3 pr-4">
                        <Link
                          to={createPageUrl(`RequestDetail?id=${request.id}`)}
                          className="text-emerald-700 hover:text-emerald-800 font-medium"
                        >
                          {request.request_number || request.id}
                        </Link>
                      </td>
                      <td className="py-3 pr-4">{request.csg_code || "-"}</td>
                      <td className="py-3 pr-4">{request.orchard_name || "-"}</td>
                      <td className="py-3 pr-4">{request.scheduled_date || "-"}</td>
                      <td className="py-3 pr-4">
                        <Badge variant="outline">{statusLabel(request.status, t, language)}</Badge>
                      </td>
                      <td className="py-3 pr-0">
                        {request.status === "completed" ? (
                          <Button
                            variant="outline"
                            className="gap-2"
                            onClick={() => exportRequestPdf(request, language)}
                          >
                            <FileDown className="w-4 h-4" />
                            {t.exportResults}
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            disabled
                            onClick={() => toast.info(language === "es" ? "Disponible al finalizar" : "Available when completed")}
                          >
                            {t.exportResults}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
