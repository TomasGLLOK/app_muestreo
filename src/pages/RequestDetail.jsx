import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, MapPin, Trash2, User } from "lucide-react";
import { createPageUrl } from "@/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  deleteSamplingRequest,
  getSamplingRequestById,
  reassignSamplingRequestSampler
} from "@/api/services/sampling-requests";
import { listActiveSamplers } from "@/api/services/reference-data";
import { useLanguage } from "@/components/LanguageContext";
import { useTranslations } from "@/components/translations";
import { useState } from "react";
import { toast } from "sonner";

export default function RequestDetail() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestId = searchParams.get("id");
  const { language } = useLanguage();
  const t = useTranslations(language);
  const queryClient = useQueryClient();
  const [newSamplerId, setNewSamplerId] = useState("");

  const statusLabels = {
    draft: t.draft,
    pending_sampler: language === "es" ? "Pendiente de confirmación" : "Pending confirmation",
    assigned: t.assigned,
    in_progress: t.inProgress,
    completed: t.completed,
    with_incidents: t.withIncidents
  };

  const { data: request, isLoading, isError } = useQuery({
    queryKey: ["sampling-request", requestId],
    queryFn: () => getSamplingRequestById(requestId),
    enabled: Boolean(requestId)
  });

  const { data: samplers = [] } = useQuery({
    queryKey: ["samplers", "request-detail", request?.orchard_id || ""],
    queryFn: () => listActiveSamplers(request?.orchard_id),
    enabled: Boolean(request?.orchard_id)
  });

  const reassignMutation = useMutation({
    mutationFn: () => reassignSamplingRequestSampler(requestId, newSamplerId),
    onSuccess: () => {
      toast.success(language === "es" ? "Solicitud reenviada al muestreador" : "Request sent to sampler");
      setNewSamplerId("");
      queryClient.invalidateQueries({ queryKey: ["sampling-request", requestId] });
      queryClient.invalidateQueries({ queryKey: ["sampling-requests"] });
      queryClient.invalidateQueries({ queryKey: ["notifications", "unread"] });
    },
    onError: (error) => {
      toast.error(error?.message || (language === "es" ? "No fue posible reasignar" : "Could not reassign request"));
    }
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteSamplingRequest(requestId),
    onSuccess: () => {
      toast.success(t.requestDeleted);
      queryClient.invalidateQueries({ queryKey: ["sampling-requests"] });
      queryClient.invalidateQueries({ queryKey: ["notifications", "unread"] });
      navigate(createPageUrl("Dashboard"));
    },
    onError: (error) => {
      toast.error(error?.message || t.errorDeletingRequest);
    }
  });

  if (!requestId) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <p className="text-slate-600">{t.noRequestId}</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <p className="text-slate-600">{t.loadingRequest}</p>
      </div>
    );
  }

  if (isError || !request) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <p className="text-slate-600">{t.loadRequestError}</p>
      </div>
    );
  }
  const canDeleteRequest = request.status === "draft" || request.status === "pending_sampler";
  const hasExecutionResults = Boolean(
    request.execution_field_condition ||
    request.execution_sample_count !== null ||
    request.execution_sample_quantity !== null ||
    request.execution_temperature_c !== null
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <Link
        to={createPageUrl("Dashboard")}
        className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft className="w-4 h-4" />
        {t.backToDashboard}
      </Link>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            <span>{request.request_number || request.id}</span>
            <Badge>{statusLabels[request.status] || request.status}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-700">
          <p className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-slate-400" />
            {request.csg_code || "N/A"} - {request.orchard_name || t.noOrchard}
          </p>
          <p className="flex items-center gap-2">
            <User className="w-4 h-4 text-slate-400" />
            {request.sampler_name || t.noSamplerAssigned}
          </p>
          <p className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-slate-400" />
            {request.scheduled_date || t.noDate}
          </p>
          {request.notes && <p>{request.notes}</p>}
        </CardContent>
      </Card>
      {canDeleteRequest ? (
        <div className="flex justify-end">
          <Button
            variant="outline"
            className="border-red-200 text-red-700 hover:bg-red-50"
            onClick={() => {
              if (window.confirm(t.deleteRequestConfirm)) {
                deleteMutation.mutate();
              }
            }}
            disabled={deleteMutation.isPending}
          >
            <Trash2 className="w-4 h-4 mr-2" />
            {deleteMutation.isPending ? t.deletingRequest : t.deleteRequest}
          </Button>
        </div>
      ) : null}

      {request.status === "draft" ? (
        <Card>
          <CardHeader>
            <CardTitle>{language === "es" ? "Reenviar a muestreador" : "Resend to sampler"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select value={newSamplerId} onValueChange={setNewSamplerId}>
              <SelectTrigger>
                <SelectValue
                  placeholder={language === "es" ? "Selecciona un muestreador disponible" : "Select an available sampler"}
                />
              </SelectTrigger>
              <SelectContent>
                {samplers.map((sampler) => (
                  <SelectItem key={sampler.id} value={sampler.id}>
                    {sampler.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              onClick={() => reassignMutation.mutate()}
              disabled={!newSamplerId || reassignMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              {reassignMutation.isPending
                ? (language === "es" ? "Reenviando..." : "Sending...")
                : (language === "es" ? "Reenviar solicitud" : "Resend request")}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {hasExecutionResults ? (
        <Card>
          <CardHeader>
            <CardTitle>{language === "es" ? "Resultados de ejecución" : "Execution results"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-700">
            <p><strong>{language === "es" ? "Estado de terreno" : "Field condition"}:</strong> {request.execution_field_condition || "-"}</p>
            <p><strong>{language === "es" ? "¿Existe erosión?" : "Erosion"}:</strong> {request.execution_has_erosion || "-"}</p>
            <p><strong>{language === "es" ? "Etapa fenológica" : "Phenological stage"}:</strong> {request.execution_phenological_stage || "-"}</p>
            <p><strong>{language === "es" ? "Clima reciente" : "Recent weather"}:</strong> {request.execution_recent_weather || "-"}</p>
            <p><strong>{language === "es" ? "Riego" : "Irrigation"}:</strong> {request.execution_irrigation || "-"}</p>
            <p><strong>{language === "es" ? "Riesgo deriva aplicaciones vecinas" : "Drift risk"}:</strong> {request.execution_drift_risk || "-"}</p>
            <p><strong>{language === "es" ? "Residuos/envases visibles" : "Visible residues"}:</strong> {request.execution_visible_residues || "-"}</p>
            <p><strong>{language === "es" ? "Cierre perimetral" : "Perimeter closure"}:</strong> {request.execution_perimeter_closure || "-"}</p>
            <p><strong>{language === "es" ? "N° de muestras" : "Sample count"}:</strong> {request.execution_sample_count ?? "-"}</p>
            <p><strong>{language === "es" ? "Litros o Kg de la muestra" : "Sample quantity"}:</strong> {request.execution_sample_quantity ?? "-"}</p>
            <p><strong>{language === "es" ? "Temperatura (°C)" : "Temperature (°C)"}:</strong> {request.execution_temperature_c ?? "-"}</p>
            <p>
              <strong>{language === "es" ? "Tipo de contenedor" : "Container type"}:</strong>{" "}
              {request.execution_container_type || "-"}
              {request.execution_container_type === "Otro" && request.execution_container_type_other
                ? ` (${request.execution_container_type_other})`
                : ""}
            </p>
            <p>
              <strong>{language === "es" ? "Entrega de muestra" : "Sample delivery"}:</strong>{" "}
              {request.execution_sample_delivery || "-"}
              {request.execution_sample_delivery === "Otro" && request.execution_sample_delivery_other
                ? ` (${request.execution_sample_delivery_other})`
                : ""}
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
