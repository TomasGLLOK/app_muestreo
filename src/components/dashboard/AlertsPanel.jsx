import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { 
  AlertTriangle, 
  Clock, 
  UserX, 
  FileWarning, 
  ShieldAlert,
  Bell
} from "lucide-react";
import { format, differenceInDays, isPast } from "date-fns";
import { es, enUS } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useTranslations } from "@/components/translations";
import { parseApiDate } from "@/lib/date-utils";

export default function AlertsPanel({
  samplers,
  requests,
  notifications = [],
  onMarkNotificationRead,
  language = 'es'
}) {
  const t = useTranslations(language);
  const locale = language === 'es' ? es : enUS;
  const alerts = [];
  const getRequestCode = (request) => request.request_number || `SOL-${String(request.id || "").slice(-6)}`;

  notifications.forEach((item) => {
    alerts.push({
      id: `notification-${item.id}`,
      type: item.type === "warning" ? "warning" : "info",
      icon: Bell,
      title: item.title,
      description: item.message,
      notificationId: item.id,
      isNotification: true
    });
  });
  
  // Check for certificates about to expire (within 30 days)
  samplers.forEach(sampler => {
    if (sampler.certification_expiry) {
      const expiryDate = parseApiDate(sampler.certification_expiry);
      if (!expiryDate) return;
      const daysUntilExpiry = differenceInDays(expiryDate, new Date());
      
      if (daysUntilExpiry <= 0) {
        alerts.push({
          id: `cert-expired-${sampler.id}`,
          type: "critical",
          icon: ShieldAlert,
          title: language === 'es' ? 'Certificación vencida' : 'Expired certification',
          description: `${sampler.full_name} - ${language === 'es' ? 'Venció el' : 'Expired on'} ${format(expiryDate, "d MMM", { locale })}`
        });
      } else if (daysUntilExpiry <= 30) {
        alerts.push({
          id: `cert-expiring-${sampler.id}`,
          type: "warning",
          icon: Clock,
          title: t.expiringCertification,
          description: `${sampler.full_name} - ${language === 'es' ? `Vence en ${daysUntilExpiry} días` : `Expires in ${daysUntilExpiry} days`}`
        });
      }
    }
  });

  // Check for unassigned requests (one event per request)
  const unassignedRequests = requests.filter(r =>
    r.status === "draft" && !r.sampler_id
  );
  unassignedRequests.forEach((request) => {
    const requestCode = getRequestCode(request);
    alerts.push({
      id: `unassigned-${request.id}`,
      type: "warning",
      icon: UserX,
      title: language === "es" ? "Solicitud sin asignar" : "Unassigned request",
      description:
        language === "es"
          ? `La solicitud ${requestCode} requiere asignación de muestreador`
          : `Request ${requestCode} requires sampler assignment`,
    });
  });

  // Check for overdue requests (one event per request)
  const overdueRequests = requests.filter(r => {
    if (!r.scheduled_date || r.status === "completed") return false;
    const date = parseApiDate(r.scheduled_date);
    if (!date) return false;
    return isPast(date) && r.status !== "completed";
  });
  overdueRequests.forEach((request) => {
    const requestCode = getRequestCode(request);
    alerts.push({
      id: `overdue-${request.id}`,
      type: "critical",
      icon: AlertTriangle,
      title: language === "es" ? "Solicitud vencida" : "Overdue request",
      description:
        language === "es"
          ? `La solicitud ${requestCode} pasó su fecha programada`
          : `Request ${requestCode} passed its scheduled date`,
    });
  });

  // Check for requests with incidents
  const incidentRequests = requests.filter(r => r.status === "with_incidents");
  if (incidentRequests.length > 0) {
    alerts.push({
      id: "incident-requests",
      type: "info",
      icon: FileWarning,
      title: language === 'es' ? 'Solicitudes con incidencias' : 'Requests with incidents',
      description: `${incidentRequests.length} ${language === 'es' ? 'muestreos reportaron problemas' : 'samplings reported issues'}`
    });
  }

  const typeStyles = {
    critical: "border-l-red-500 bg-red-50/50",
    warning: "border-l-transparent bg-amber-50/50",
    info: "border-l-emerald-500 bg-emerald-50/50"
  };

  const iconStyles = {
    critical: "text-red-500 bg-red-100",
    warning: "text-amber-500 bg-amber-100",
    info: "text-emerald-500 bg-emerald-100"
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.5 }}
      className="bg-white rounded-2xl border border-slate-100 overflow-hidden"
    >
      <div className="p-5 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{t.alertsNotifications}</h3>
          <p className="text-sm text-slate-500 mt-1">
            {language === 'es' ? 'Eventos que requieren atención' : 'Events requiring attention'}
          </p>
        </div>
        {alerts.length > 0 && (
          <Badge className="bg-red-100 text-red-700">
            {alerts.length} {alerts.length === 1 ? (language === 'es' ? 'alerta' : 'alert') : (language === 'es' ? 'alertas' : 'alerts')}
          </Badge>
        )}
      </div>
      <div className="divide-y divide-slate-50 max-h-[300px] overflow-y-auto">
        {alerts.length === 0 ? (
          <div className="p-8 text-center">
            <Bell className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500">{t.noAlerts}</p>
            <p className="text-sm text-slate-400 mt-1">
              {language === 'es' ? 'Todo está en orden' : 'Everything is in order'}
            </p>
          </div>
        ) : (
          alerts.map((alert, index) => {
            const Icon = alert.icon;
            return (
              <motion.div
                key={alert.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05 }}
                className={cn(
                  "p-4 border-l-4 hover:bg-slate-50/50 transition-colors cursor-pointer",
                  typeStyles[alert.type]
                )}
              >
                <div className="flex items-start gap-3">
                  <div className={cn(
                    "p-2 rounded-lg",
                    iconStyles[alert.type]
                  )}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-900">{alert.title}</p>
                    <p className="text-sm text-slate-500 mt-0.5">{alert.description}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs shrink-0"
                    onClick={() => {
                      if (alert.isNotification && onMarkNotificationRead) {
                        onMarkNotificationRead(alert.notificationId);
                      }
                    }}
                  >
                    {language === 'es' ? 'Marcar leída' : 'Mark as read'}
                  </Button>
                </div>
              </motion.div>
            );
          })
        )}
      </div>
    </motion.div>
  );
}
