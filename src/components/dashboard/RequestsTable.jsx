import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Clock, MapPin, User, ChevronRight } from "lucide-react";
import { format, isToday, isTomorrow, isPast, differenceInDays } from "date-fns";
import { es, enUS } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useTranslations } from "@/components/translations";
import { parseApiDate } from "@/lib/date-utils";

export default function RequestsTable({ requests, onViewRequest, language = 'es' }) {
  const t = useTranslations(language);
  const locale = language === 'es' ? es : enUS;
  
  const statusConfig = {
    draft: { label: t.draft, color: "bg-slate-100 text-slate-700" },
    assigned: { label: t.assigned, color: "bg-emerald-100 text-emerald-700" },
    in_progress: { label: t.inProgress, color: "bg-amber-100 text-amber-700" },
    completed: { label: t.completed, color: "bg-emerald-100 text-emerald-700" },
    with_incidents: { label: t.withIncidents, color: "bg-red-100 text-red-700" }
  };

  const priorityConfig = {
    low: { label: t.low, color: "text-slate-500" },
    medium: { label: t.medium, color: "text-emerald-500" },
    high: { label: t.high, color: "text-amber-500" },
    critical: { label: t.critical, color: "text-red-500" }
  };

  function getDateAlert(dateStr) {
    if (!dateStr) return null;
    const date = parseApiDate(dateStr);
    if (!date) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    if (isPast(date) && !isToday(date)) {
      return { type: "overdue", label: t.overdue, color: "bg-red-500" };
    }
    if (isToday(date)) {
      return { type: "today", label: t.today, color: "bg-amber-500" };
    }
    if (isTomorrow(date)) {
      return { type: "tomorrow", label: t.tomorrow, color: "bg-emerald-500" };
    }
    const days = differenceInDays(date, today);
    if (days <= 3) {
      return { type: "soon", label: t.inDays.replace('{{days}}', days), color: "bg-emerald-400" };
    }
    return null;
  }

  if (!requests || requests.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-100 p-8 text-center">
        <Clock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
        <p className="text-slate-500">{t.noRequests}</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2 }}
      className="bg-white rounded-2xl border border-slate-100 overflow-hidden"
    >
      <div className="p-5 border-b border-slate-100">
        <h3 className="text-lg font-semibold text-slate-900">{t.upcomingCritical}</h3>
        <p className="text-sm text-slate-500 mt-1">
          {language === 'es' ? 'Muestreos que requieren atención inmediata' : 'Samplings requiring immediate attention'}
        </p>
      </div>
      <div className="divide-y divide-slate-50">
        {requests.map((request, index) => {
          const dateAlert = getDateAlert(request.scheduled_date);
          const status = statusConfig[request.status] || statusConfig.draft;
          const priority = priorityConfig[request.priority] || priorityConfig.medium;
          const scheduledDate = parseApiDate(request.scheduled_date);
          
          return (
            <motion.div
              key={request.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05 }}
              className="p-4 hover:bg-slate-50/50 transition-colors cursor-pointer group"
              onClick={() => onViewRequest?.(request)}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {request.request_number || `SOL-${request.id?.slice(-6)}`}
                    </span>
                    <Badge className={cn("text-xs font-medium", status.color)}>
                      {status.label}
                    </Badge>
                    {dateAlert && (
                      <span className={cn(
                        "text-xs font-medium px-2 py-0.5 rounded-full text-white",
                        dateAlert.color
                      )}>
                        {dateAlert.label}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-sm text-slate-500">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {request.csg_code || "N/A"} - {request.orchard_name || (language === 'es' ? 'Sin huerto' : 'No orchard')}
                    </span>
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5" />
                      {request.sampler_name || (language === 'es' ? 'Sin asignar' : 'Unassigned')}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {request.scheduled_date 
                        ? (scheduledDate ? format(scheduledDate, "d MMM yyyy", { locale }) : (language === 'es' ? 'Sin fecha' : 'No date'))
                        : (language === 'es' ? 'Sin fecha' : 'No date')}
                      {request.scheduled_time ? ` ${request.scheduled_time}` : ""}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {(request.priority === "critical" || request.priority === "high") && (
                    <AlertTriangle className={cn("w-5 h-5", priority.color)} />
                  )}
                  <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-slate-500 transition-colors" />
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}
