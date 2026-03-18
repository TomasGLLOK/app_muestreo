import { useState, useMemo, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FileText,
  FileEdit,
  UserCheck,
  Play,
  CheckCircle,
  AlertTriangle,
  Plus,
  CalendarDays,
  RefreshCw,
  Bell
} from "lucide-react";

import StatsCard from "@/components/dashboard/StatsCard";
import RequestsTable from "@/components/dashboard/RequestsTable";
import SamplingMap from "@/components/dashboard/SamplingMap";
import SamplerWorkload from "@/components/dashboard/SamplerWorkload";
import AlertsPanel from "@/components/dashboard/AlertsPanel";
import QuickFilters from "@/components/dashboard/QuickFilters";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLanguage } from "@/components/LanguageContext";
import { useTranslations } from "@/components/translations";
import { listSamplingRequests } from "@/api/services/sampling-requests";
import { listPublicCountries, listPublicRegions } from "@/api/services/auth";
import { listSamplers } from "@/api/services/reference-data";
import { listNotifications, markNotificationRead } from "@/api/services/notifications";
import { parseApiDate } from "@/lib/date-utils";
import { differenceInDays, isPast } from "date-fns";

export default function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { language } = useLanguage();
  const t = useTranslations(language);
  const [filters, setFilters] = useState({
    search: "",
    dateRange: null,
    country: "all",
    regions: [],
    status: "all",
    sampler: "all"
  });

  // Fetch data
  const { data: requests = [], isLoading: loadingRequests, refetch: refetchRequests } = useQuery({
    queryKey: ["sampling-requests"],
    queryFn: listSamplingRequests
  });

  const { data: samplers = [], isLoading: loadingSamplers } = useQuery({
    queryKey: ["samplers"],
    queryFn: listSamplers
  });

  const { data: countries = [] } = useQuery({
    queryKey: ["public-countries"],
    queryFn: listPublicCountries,
    enabled: true
  });

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => listNotifications(true),
    refetchInterval: 15000
  });

  const markNotificationMutation = useMutation({
    mutationFn: (notificationId) => markNotificationRead(notificationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications", "unread"] });
    }
  });

  const countryOptions = useMemo(
    () =>
      countries
        .map((value) => String(value || "").trim())
        .filter(Boolean)
        .map((name) => ({ value: name, label: name })),
    [countries]
  );

  const selectedCountry = filters.country && filters.country !== "all"
    ? filters.country
    : "";

  const { data: countryRegions = [] } = useQuery({
    queryKey: ["public-regions", selectedCountry],
    queryFn: () => listPublicRegions(selectedCountry),
    enabled: Boolean(selectedCountry)
  });

  const regionOptions = useMemo(() => {
    const values = countryRegions
      .map((value) => String(value || "").trim())
      .filter(Boolean);
    return values.map((name) => ({ value: name, label: name }));
  }, [countryRegions]);

  useEffect(() => {
    const allowed = new Set(regionOptions.map((item) => item.value));
    setFilters((prev) => {
      const current = Array.isArray(prev.regions) ? prev.regions : [];
      const next = current.filter((value) => allowed.has(value));
      if (next.length === current.length) return prev;
      return { ...prev, regions: next };
    });
  }, [regionOptions]);

  // Filter requests based on active filters
  const filteredRequests = useMemo(() => {
    return requests.filter(request => {
      // Search filter
      if (filters.search) {
        const searchLower = filters.search.toLowerCase();
        const matchesSearch = 
          request.csg_code?.toLowerCase().includes(searchLower) ||
          request.orchard_name?.toLowerCase().includes(searchLower) ||
          request.request_number?.toLowerCase().includes(searchLower);
        if (!matchesSearch) return false;
      }

      // Date range filter
      if (filters.dateRange?.from) {
        const requestDate = parseApiDate(request.scheduled_date);
        if (!requestDate) return false;
        if (requestDate < filters.dateRange.from) return false;
        if (filters.dateRange.to && requestDate > filters.dateRange.to) return false;
      }

      // Region filter
      const requestZone = request.region || request.zone || "";
      if (Array.isArray(filters.regions) && filters.regions.length > 0 && !filters.regions.includes(requestZone)) {
        return false;
      }
      if (filters.country !== "all") {
        const requestCountry = request.country || "";
        if (requestCountry !== filters.country) return false;
      }

      // Status filter
      if (filters.status !== "all" && request.status !== filters.status) return false;

      // Sampler filter
      if (filters.sampler !== "all" && request.sampler_id !== filters.sampler) return false;

      return true;
    });
  }, [requests, filters]);

  // Calculate stats
  const stats = useMemo(() => {
    return {
      total: filteredRequests.length,
      draft: filteredRequests.filter(r => r.status === "draft").length,
      assigned: filteredRequests.filter(r => r.status === "assigned").length,
      inProgress: filteredRequests.filter(r => r.status === "in_progress").length,
      completed: filteredRequests.filter(r => r.status === "completed").length,
      withIncidents: filteredRequests.filter(r => r.status === "with_incidents").length
    };
  }, [filteredRequests]);

  // Get critical/upcoming requests (next 7 days or overdue)
  const criticalRequests = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const nextWeek = new Date(today);
    nextWeek.setDate(nextWeek.getDate() + 7);

    return filteredRequests
      .filter(r => {
        if (r.status === "completed") return false;
        if (!r.scheduled_date) return true; // No date = needs attention
        const date = parseApiDate(r.scheduled_date);
        if (!date) return true;
        return date <= nextWeek || r.priority === "critical" || r.priority === "high";
      })
      .sort((a, b) => {
        // Sort by: overdue first, then by date
        const dateA = parseApiDate(a.scheduled_date) || new Date("2099-12-31");
        const dateB = parseApiDate(b.scheduled_date) || new Date("2099-12-31");
        return dateA - dateB;
      })
      .slice(0, 8);
  }, [filteredRequests]);

  const clearFilters = () => {
    setFilters({
      search: "",
      dateRange: null,
      country: "all",
      regions: [],
      status: "all",
      sampler: "all"
    });
  };

  const isLoading = loadingRequests || loadingSamplers;
  const unresolvedAlertsCount = useMemo(() => {
    let count = 0;

    // Unread notifications from backend
    count += notifications.length;

    // Certificate alerts (expired or expiring within 30 days)
    samplers.forEach((sampler) => {
      if (!sampler.certification_expiry) return;
      const expiryDate = parseApiDate(sampler.certification_expiry);
      if (!expiryDate) return;
      const daysUntilExpiry = differenceInDays(expiryDate, new Date());
      if (daysUntilExpiry <= 30) count += 1;
    });

    // Unassigned drafts
    const unassignedRequests = filteredRequests.filter(
      (request) => request.status === "draft" && !request.sampler_id
    );
    count += unassignedRequests.length;

    // Overdue requests
    const overdueRequests = filteredRequests.filter((request) => {
      if (!request.scheduled_date || request.status === "completed") return false;
      const date = parseApiDate(request.scheduled_date);
      if (!date) return false;
      return isPast(date) && request.status !== "completed";
    });
    count += overdueRequests.length;

    // Requests with incidents
    const incidentRequests = filteredRequests.filter((request) => request.status === "with_incidents");
    if (incidentRequests.length > 0) count += 1;

    return count;
  }, [notifications, samplers, filteredRequests]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6"
        >
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {t.dashboardTitle}
            </h1>
            <p className="text-slate-500 mt-1">
              {t.dashboardSubtitle}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="relative"
                  aria-label={t.alertsNotifications}
                >
                  <Bell className="w-4 h-4" />
                  {unresolvedAlertsCount > 0 ? (
                    <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[10px] leading-5 font-semibold">
                      {unresolvedAlertsCount > 99 ? "99+" : unresolvedAlertsCount}
                    </span>
                  ) : null}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[420px] p-0 border-none shadow-none bg-transparent">
                <AlertsPanel
                  samplers={samplers}
                  requests={filteredRequests}
                  notifications={notifications}
                  onMarkNotificationRead={(notificationId) => markNotificationMutation.mutate(notificationId)}
                  language={language}
                />
              </PopoverContent>
            </Popover>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => refetchRequests()}
              className="gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              {t.refresh}
            </Button>
            <Link to={createPageUrl("Calendar")}>
              <Button variant="outline" size="sm" className="gap-2">
                <CalendarDays className="w-4 h-4" />
                {t.calendar}
              </Button>
            </Link>
            <Link to={createPageUrl("NewRequest")}>
              <Button size="sm" className="gap-2 bg-emerald-600 hover:bg-emerald-700">
                <Plus className="w-4 h-4" />
                {t.newRequest}
              </Button>
            </Link>
          </div>
        </motion.div>

        {/* Quick Filters */}
        <div className="mb-6">
          <QuickFilters
            filters={filters}
            onFiltersChange={setFilters}
            samplers={samplers}
            countryOptions={countryOptions}
            regionOptions={regionOptions}
            onClearFilters={clearFilters}
            language={language}
          />
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
          {isLoading ? (
            Array(6).fill(0).map((_, i) => (
              <Skeleton key={i} className="h-[120px] rounded-2xl" />
            ))
          ) : (
            <>
              <StatsCard
                title={t.totalRequests}
                value={stats.total}
                icon={FileText}
                color="slate"
                delay={0}
              />
              <StatsCard
                title={t.draftRequests}
                value={stats.draft}
                icon={FileEdit}
                color="slate"
                delay={0.05}
              />
              <StatsCard
                title={t.assignedRequests}
                value={stats.assigned}
                icon={UserCheck}
                color="emerald"
                delay={0.1}
              />
              <StatsCard
                title={t.inProgressRequests}
                value={stats.inProgress}
                icon={Play}
                color="amber"
                delay={0.15}
              />
              <StatsCard
                title={t.completedRequests}
                value={stats.completed}
                icon={CheckCircle}
                color="green"
                delay={0.2}
              />
              <StatsCard
                title={t.withIncidents}
                value={stats.withIncidents}
                icon={AlertTriangle}
                color="red"
                delay={0.25}
              />
            </>
          )}
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Left Column - Requests Table & Map */}
          <div className="xl:col-span-2 space-y-6">
            <RequestsTable 
              requests={criticalRequests}
              onViewRequest={(request) => {
                navigate(createPageUrl(`RequestDetail?id=${request.id}`));
              }}
              language={language}
            />
            <SamplingMap requests={filteredRequests} language={language} />
          </div>

          {/* Right Column - Workload & Alerts */}
          <div className="space-y-6">
            <SamplerWorkload 
              samplers={samplers} 
              requests={filteredRequests}
              language={language}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
