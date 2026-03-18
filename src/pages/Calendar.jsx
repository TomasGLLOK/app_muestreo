import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  MapPin,
  User,
  Clock
} from "lucide-react";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  isToday,
  addMonths,
  subMonths,
  startOfWeek,
  endOfWeek
} from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { listSamplingRequests } from "@/api/services/sampling-requests";
import { parseApiDate } from "@/lib/date-utils";

const statusColors = {
  draft: "bg-slate-200 text-slate-700 border-slate-300",
  pending_sampler: "bg-violet-100 text-violet-700 border-violet-200",
  assigned: "bg-blue-100 text-blue-700 border-blue-200",
  in_progress: "bg-amber-100 text-amber-700 border-amber-200",
  completed: "bg-emerald-100 text-emerald-700 border-emerald-200",
  with_incidents: "bg-red-100 text-red-700 border-red-200"
};

const statusLabels = {
  draft: "Borrador",
  pending_sampler: "Pendiente",
  assigned: "Asignada",
  in_progress: "En ejecución",
  completed: "Completada",
  with_incidents: "Con incidencias"
};

export default function CalendarPage() {
  const navigate = useNavigate();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(null);
  const [filterZone, setFilterZone] = useState("all");

  const { data: requests = [] } = useQuery({
    queryKey: ["sampling-requests"],
    queryFn: listSamplingRequests
  });

  // Filter requests by zone
  const filteredRequests = useMemo(() => {
    if (filterZone === "all") return requests;
    return requests.filter(r => r.zone === filterZone);
  }, [requests, filterZone]);

  // Get calendar days
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: calendarStart, end: calendarEnd });
  }, [currentMonth]);

  // Group requests by date
  const requestsByDate = useMemo(() => {
    const grouped = {};
    filteredRequests.forEach(request => {
      if (request.scheduled_date) {
        const requestDate = parseApiDate(request.scheduled_date);
        if (!requestDate) return;
        const dateKey = format(requestDate, "yyyy-MM-dd");
        if (!grouped[dateKey]) grouped[dateKey] = [];
        grouped[dateKey].push(request);
      }
    });
    return grouped;
  }, [filteredRequests]);

  // Get requests for selected date
  const selectedDateRequests = useMemo(() => {
    if (!selectedDate) return [];
    const dateKey = format(selectedDate, "yyyy-MM-dd");
    return requestsByDate[dateKey] || [];
  }, [selectedDate, requestsByDate]);

  const goToPreviousMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const goToNextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const goToToday = () => {
    setCurrentMonth(new Date());
    setSelectedDate(new Date());
  };

  const weekDays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6"
        >
          <div>
            <Link 
              to={createPageUrl("Dashboard")}
              className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al Dashboard
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Calendario de Muestreos
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Select value={filterZone} onValueChange={setFilterZone}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Todas las zonas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las zonas</SelectItem>
                <SelectItem value="Norte">Norte</SelectItem>
                <SelectItem value="Sur">Sur</SelectItem>
                <SelectItem value="Centro">Centro</SelectItem>
                <SelectItem value="Occidente">Occidente</SelectItem>
                <SelectItem value="Oriente">Oriente</SelectItem>
              </SelectContent>
            </Select>
            <Link to={createPageUrl("NewRequest")}>
              <Button size="sm" className="gap-2 bg-emerald-600 hover:bg-emerald-700">
                <Plus className="w-4 h-4" />
                Nueva Solicitud
              </Button>
            </Link>
          </div>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Calendar Grid */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="lg:col-span-2 bg-white rounded-2xl border border-slate-100 overflow-hidden"
          >
            {/* Calendar Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="icon" onClick={goToPreviousMonth}>
                  <ChevronLeft className="w-5 h-5" />
                </Button>
                <h2 className="text-lg font-semibold text-slate-900 min-w-[180px] text-center capitalize">
                  {format(currentMonth, "MMMM yyyy", { locale: es })}
                </h2>
                <Button variant="ghost" size="icon" onClick={goToNextMonth}>
                  <ChevronRight className="w-5 h-5" />
                </Button>
              </div>
              <Button variant="outline" size="sm" onClick={goToToday}>
                Hoy
              </Button>
            </div>

            {/* Week Days Header */}
            <div className="grid grid-cols-7 border-b border-slate-100">
              {weekDays.map(day => (
                <div key={day} className="p-3 text-center text-sm font-medium text-slate-500">
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar Days */}
            <div className="grid grid-cols-7">
              {calendarDays.map((day, index) => {
                const dateKey = format(day, "yyyy-MM-dd");
                const dayRequests = requestsByDate[dateKey] || [];
                const isCurrentMonth = isSameMonth(day, currentMonth);
                const isSelected = selectedDate && isSameDay(day, selectedDate);
                const isDayToday = isToday(day);

                return (
                  <div
                    key={index}
                    onClick={() => setSelectedDate(day)}
                    className={cn(
                      "min-h-[100px] p-2 border-b border-r border-slate-100 cursor-pointer transition-colors",
                      !isCurrentMonth && "bg-slate-50/50",
                      isSelected && "bg-emerald-50",
                      "hover:bg-slate-50"
                    )}
                  >
                    <div className={cn(
                      "text-sm font-medium mb-1",
                      !isCurrentMonth && "text-slate-400",
                      isDayToday && "text-emerald-600"
                    )}>
                      <span className={cn(
                        "inline-flex items-center justify-center w-7 h-7 rounded-full",
                        isDayToday && "bg-emerald-600 text-white"
                      )}>
                        {format(day, "d")}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {dayRequests.slice(0, 3).map(request => (
                        <div
                          key={request.id}
                          className={cn(
                            "text-xs px-1.5 py-0.5 rounded border truncate",
                            statusColors[request.status]
                          )}
                        >
                          {request.csg_code}
                        </div>
                      ))}
                      {dayRequests.length > 3 && (
                        <div className="text-xs text-slate-500 pl-1">
                          +{dayRequests.length - 3} más
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>

          {/* Selected Date Details */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-white rounded-2xl border border-slate-100 overflow-hidden"
          >
            <div className="p-4 border-b border-slate-100">
              <h3 className="font-semibold text-slate-900">
                {selectedDate 
                  ? format(selectedDate, "EEEE d 'de' MMMM", { locale: es })
                  : "Selecciona una fecha"}
              </h3>
              {selectedDate && (
                <p className="text-sm text-slate-500 mt-1">
                  {selectedDateRequests.length} {selectedDateRequests.length === 1 ? "muestreo" : "muestreos"}
                </p>
              )}
            </div>
            <div className="divide-y divide-slate-50 max-h-[600px] overflow-y-auto">
              {!selectedDate ? (
                <div className="p-8 text-center text-slate-500">
                  <Clock className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                  <p>Selecciona una fecha para ver los muestreos programados</p>
                </div>
              ) : selectedDateRequests.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  <Clock className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                  <p>No hay muestreos programados</p>
                  <Link to={createPageUrl("NewRequest")}>
                    <Button size="sm" variant="outline" className="mt-4">
                      <Plus className="w-4 h-4 mr-2" />
                      Crear solicitud
                    </Button>
                  </Link>
                </div>
              ) : (
                selectedDateRequests.map(request => (
                  <div
                    key={request.id}
                    className="p-4 hover:bg-slate-50/50 transition-colors cursor-pointer"
                    onClick={() => {
                      navigate(createPageUrl(`RequestDetail?id=${request.id}`));
                    }}
                  >
                    <div className="flex items-start justify-between mb-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {request.request_number || `SOL-${request.id?.slice(-6)}`}
                      </span>
                      <Badge className={cn("text-xs", statusColors[request.status])}>
                        {statusLabels[request.status]}
                      </Badge>
                    </div>
                    <div className="space-y-1 text-sm text-slate-600">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>{request.csg_code} - {request.orchard_name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span>{request.sampler_name || "Sin asignar"}</span>
                      </div>
                      {request.scheduled_time && (
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{request.scheduled_time}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>

        {/* Legend */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="mt-6 flex items-center justify-center gap-4 flex-wrap"
        >
          {Object.entries(statusLabels).map(([status, label]) => (
            <div key={status} className="flex items-center gap-2 text-sm">
              <div className={cn(
                "w-3 h-3 rounded border",
                statusColors[status]
              )} />
              <span className="text-slate-600">{label}</span>
            </div>
          ))}
        </motion.div>
      </div>
    </div>
  );
}
