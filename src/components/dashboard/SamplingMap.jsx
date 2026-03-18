import { useEffect, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "lucide-react";
import { format } from "date-fns";
import { es, enUS } from "date-fns/locale";
import "leaflet/dist/leaflet.css";
import { useTranslations } from "@/components/translations";
import { parseApiDate } from "@/lib/date-utils";

const statusColors = {
  draft: "#94a3b8",
  assigned: "#3b82f6",
  in_progress: "#f59e0b",
  completed: "#10b981",
  with_incidents: "#ef4444"
};

function MapBounds({ requests }) {
  const map = useMap();
  
  useEffect(() => {
    const validRequests = requests.filter(
      (r) => r.latitude !== null && r.latitude !== undefined && r.longitude !== null && r.longitude !== undefined
    );
    if (validRequests.length > 0) {
      const bounds = validRequests.map(r => [r.latitude, r.longitude]);
      map.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [requests, map]);
  
  return null;
}

export default function SamplingMap({ requests, language = 'es' }) {
  const [mounted, setMounted] = useState(false);
  const t = useTranslations(language);
  const locale = language === 'es' ? es : enUS;
  
  const statusLabels = {
    draft: t.draft,
    assigned: t.assigned,
    in_progress: t.inProgress,
    completed: t.completed,
    with_incidents: t.withIncidents
  };
  
  useEffect(() => {
    setMounted(true);
  }, []);

  const validRequests = requests.filter(
    (r) => r.latitude !== null && r.latitude !== undefined && r.longitude !== null && r.longitude !== undefined
  );
  const defaultCenter = validRequests.length > 0 
    ? [validRequests[0].latitude, validRequests[0].longitude]
    : [19.4326, -99.1332]; // CDMX default

  if (!mounted) {
    return (
      <div className="bg-white rounded-2xl border border-slate-100 p-5 h-[400px] flex items-center justify-center">
        <div className="animate-pulse text-slate-400">{t.loadingMap}</div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.3 }}
      className="bg-white rounded-2xl border border-slate-100 overflow-hidden"
    >
      <div className="p-5 border-b border-slate-100">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{t.samplingMap}</h3>
            <p className="text-sm text-slate-500 mt-1">
              {language === 'es' ? 'Ubicación por CSG y estado' : 'Location by CSG and status'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {Object.entries(statusColors).map(([status, color]) => (
              <div key={status} className="flex items-center gap-1.5 text-xs">
                <span 
                  className="w-2.5 h-2.5 rounded-full" 
                  style={{ backgroundColor: color }}
                />
                <span className="text-slate-500">{statusLabels[status]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="h-[350px]">
        <MapContainer
          center={defaultCenter}
          zoom={6}
          className="h-full w-full"
          style={{ background: "#f1f5f9" }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapBounds requests={validRequests} />
          {validRequests.map((request) => {
            const scheduledDate = parseApiDate(request.scheduled_date);
            return (
            <CircleMarker
              key={request.id}
              center={[request.latitude, request.longitude]}
              radius={10}
              fillColor={statusColors[request.status] || statusColors.draft}
              color="#fff"
              weight={2}
              opacity={1}
              fillOpacity={0.8}
            >
              <Popup>
                <div className="p-1 min-w-[200px]">
                  <div className="font-semibold text-slate-900 mb-1">
                    {request.csg_code}
                  </div>
                  <div className="text-sm text-slate-600 mb-2">
                    {request.orchard_name}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                    <Calendar className="w-3 h-3" />
                    {request.scheduled_date 
                      ? (scheduledDate ? format(scheduledDate, "d MMM yyyy", { locale }) : (language === 'es' ? 'Sin fecha' : 'No date'))
                      : (language === 'es' ? 'Sin fecha' : 'No date')}
                  </div>
                  <Badge 
                    className="text-xs mt-2"
                    style={{ 
                      backgroundColor: `${statusColors[request.status]}20`,
                      color: statusColors[request.status]
                    }}
                  >
                    {statusLabels[request.status]}
                  </Badge>
                </div>
              </Popup>
            </CircleMarker>
            );
          })}
        </MapContainer>
      </div>
    </motion.div>
  );
}
