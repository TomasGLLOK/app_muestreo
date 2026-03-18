import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { CalendarIcon, Filter, X, Search, Check, ChevronsUpDown } from "lucide-react";
import { format } from "date-fns";
import { es, enUS } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useTranslations } from "@/components/translations";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export default function QuickFilters({ 
  filters, 
  onFiltersChange, 
  samplers,
  countryOptions,
  regionOptions,
  onClearFilters,
  language = 'es'
}) {
  const t = useTranslations(language);
  const locale = language === 'es' ? es : enUS;
  
  const statusOptions = [
    { value: "all", label: t.allStatus },
    { value: "draft", label: t.draft },
    { value: "pending_sampler", label: language === "es" ? "Pendiente" : "Pending" },
    { value: "assigned", label: t.assigned },
    { value: "in_progress", label: t.inProgress },
    { value: "completed", label: t.completed },
    { value: "with_incidents", label: t.withIncidents }
  ];

  const resolvedCountryOptions = countryOptions?.length ? countryOptions : [];
  const resolvedRegionOptions = regionOptions?.length ? regionOptions : [];
  const selectedRegions = Array.isArray(filters.regions) ? filters.regions : [];

  const activeFiltersCount = Object.entries(filters).filter(([key, value]) => {
    if (key === "status" || key === "sampler" || key === "country") return value !== "all";
    if (key === "regions") return Array.isArray(value) && value.length > 0;
    if (key === "dateRange") return value?.from || value?.to;
    if (key === "search") return value?.length > 0;
    return false;
  }).length;

  const handleFilterChange = (key, value) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="bg-white rounded-2xl border border-slate-100 p-4"
    >
      <div className="flex items-center gap-2 mb-4">
        <Filter className="w-4 h-4 text-slate-500" />
        <span className="text-sm font-medium text-slate-700">
          {language === 'es' ? 'Filtros rápidos' : 'Quick filters'}
        </span>
        {activeFiltersCount > 0 && (
          <>
            <Badge variant="secondary" className="ml-2">
              {activeFiltersCount} {t.activeFilters}
            </Badge>
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={onClearFilters}
              className="text-xs text-slate-500 hover:text-slate-700 ml-auto"
            >
              <X className="w-3 h-3 mr-1" />
              {language === 'es' ? 'Limpiar' : 'Clear'}
            </Button>
          </>
        )}
      </div>
      
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            placeholder={t.search}
            value={filters.search || ""}
            onChange={(e) => handleFilterChange("search", e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>

        {/* Date Range */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                "h-9 justify-start text-left font-normal text-sm",
                !filters.dateRange?.from && "text-slate-500"
              )}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {filters.dateRange?.from ? (
                filters.dateRange.to ? (
                  <>
                    {format(filters.dateRange.from, "d MMM", { locale })} -{" "}
                    {format(filters.dateRange.to, "d MMM", { locale })}
                  </>
                ) : (
                  format(filters.dateRange.from, "d MMM yyyy", { locale })
                )
              ) : (
                t.dateRange
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              initialFocus
              mode="range"
              defaultMonth={filters.dateRange?.from}
              selected={filters.dateRange}
              onSelect={(range) => handleFilterChange("dateRange", range)}
              numberOfMonths={2}
              locale={locale}
            />
          </PopoverContent>
        </Popover>

        {/* Country */}
        <Select
          value={filters.country || "all"}
          onValueChange={(value) => {
            onFiltersChange({
              ...filters,
              country: value,
              regions: []
            });
          }}
        >
          <SelectTrigger className="h-9 text-sm">
            <SelectValue placeholder={t.countryLabel} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t.allCountries}</SelectItem>
            {resolvedCountryOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Regions multi-select */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="h-9 justify-between text-sm font-normal"
              disabled={!filters.country || filters.country === "all"}
            >
              <span className={cn("truncate", selectedRegions.length === 0 && "text-slate-500")}>
                {selectedRegions.length > 0
                  ? `${selectedRegions.length} ${t.region}`
                  : (!filters.country || filters.country === "all"
                    ? `${t.region} (${t.countryLabel})`
                    : `${t.region} (${t.allZones})`)}
              </span>
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
            <Command>
              <CommandInput placeholder={t.region} />
              <CommandList>
                <CommandEmpty>{language === "es" ? "Sin resultados" : "No results"}</CommandEmpty>
                <CommandGroup>
                  {resolvedRegionOptions.map((option) => {
                    const isSelected = selectedRegions.includes(option.value);
                    return (
                      <CommandItem
                        key={option.value}
                        value={`${option.value} ${option.label}`.toLowerCase()}
                        onSelect={() => {
                          const next = isSelected
                            ? selectedRegions.filter((item) => item !== option.value)
                            : [...selectedRegions, option.value];
                          handleFilterChange("regions", next);
                        }}
                      >
                        <Check className={cn("mr-2 h-4 w-4", isSelected ? "opacity-100" : "opacity-0")} />
                        <span className="truncate">{option.label}</span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {/* Status */}
        <Select 
          value={filters.status || "all"} 
          onValueChange={(value) => handleFilterChange("status", value)}
        >
          <SelectTrigger className="h-9 text-sm">
            <SelectValue placeholder={language === 'es' ? 'Estado' : 'Status'} />
          </SelectTrigger>
          <SelectContent>
            {statusOptions.map(option => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Sampler */}
        <Select 
          value={filters.sampler || "all"} 
          onValueChange={(value) => handleFilterChange("sampler", value)}
        >
          <SelectTrigger className="h-9 text-sm">
            <SelectValue placeholder={language === 'es' ? 'Muestreador' : 'Sampler'} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t.allSamplers}</SelectItem>
            {samplers.map(sampler => (
              <SelectItem key={sampler.id} value={sampler.id}>
                {sampler.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </motion.div>
  );
}
