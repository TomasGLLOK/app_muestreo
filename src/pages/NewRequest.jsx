import { useEffect, useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from "@/components/ui/command";
import { toast } from "sonner";
import { format } from "date-fns";
import { enUS, es } from "date-fns/locale";
import {
  Check,
  ChevronsUpDown,
  X,
  ArrowLeft,
  CalendarIcon,
  MapPin,
  User,
  FileText,
  Save,
  Send,
  Loader2
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createSamplingRequest } from "@/api/services/sampling-requests";
import { useLanguage } from "@/components/LanguageContext";
import { useTranslations } from "@/components/translations";
import {
  listActiveSamplers,
  listOrchards,
  listProducers,
  listSpecies,
  listVarieties
} from "@/api/services/reference-data";
import { isBeforeToday } from "@/lib/date-utils";

function SearchableDropdown({
  label,
  selectedLabel,
  onSelect,
  onClear,
  options,
  placeholder,
  emptyText,
  disabled = false
}) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      {label ? <Label>{label}</Label> : null}
      <div className="mt-1.5 flex items-center gap-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className="w-full justify-between"
              disabled={disabled}
            >
              <span className={cn("truncate", !selectedLabel && "text-slate-500")}>
                {selectedLabel || placeholder}
              </span>
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
            <Command>
              <CommandInput placeholder={placeholder} />
              <CommandList>
                <CommandEmpty>{emptyText}</CommandEmpty>
                <CommandGroup>
                  {options.map((option) => (
                    <CommandItem
                      key={option.id}
                      value={option.search}
                      onSelect={() => {
                        onSelect(option);
                        setOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          selectedLabel === option.selectedMatchValue ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <span className="truncate">{option.label}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {selectedLabel && onClear ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`clear-${label || "field"}`}
            onClick={onClear}
            disabled={disabled}
          >
            <X className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export default function NewRequest() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { language } = useLanguage();
  const t = useTranslations(language);
  const dateLocale = language === "es" ? es : enUS;
  
  const [formData, setFormData] = useState({
    producer_id: "",
    orchard_id: "",
    species_id: "",
    variety_id: "",
    sampler_id: "",
    scheduled_date: null,
    scheduled_time: "",
    priority: "medium",
    sample_type: "",
    sample_kind: "",
    production_type: "",
    sampling_pattern: "",
    sampling_service_type: "",
    sampling_stage: "",
    sampling_stage_other: "",
    notes: ""
  });

  const priorityOptions = useMemo(
    () => [
      { value: "low", label: t.low },
      { value: "medium", label: t.medium },
      { value: "high", label: t.high },
      { value: "critical", label: t.critical }
    ],
    [t.critical, t.high, t.low, t.medium]
  );

  const { data: producers = [] } = useQuery({
    queryKey: ["producers"],
    queryFn: listProducers
  });

  const { data: orchards = [] } = useQuery({
    queryKey: ["orchards"],
    queryFn: listOrchards
  });

  const { data: species = [] } = useQuery({
    queryKey: ["species", formData.orchard_id || ""],
    queryFn: () => listSpecies(formData.orchard_id),
    enabled: Boolean(formData.orchard_id)
  });

  const { data: varieties = [] } = useQuery({
    queryKey: ["varieties", formData.orchard_id || ""],
    queryFn: () => listVarieties(formData.orchard_id),
    enabled: Boolean(formData.orchard_id)
  });

  const { data: samplers = [] } = useQuery({
    queryKey: ["samplers", formData.orchard_id || ""],
    queryFn: () => listActiveSamplers(formData.orchard_id),
    enabled: Boolean(formData.orchard_id)
  });

  const selectedOrchard = orchards.find(o => o.id === formData.orchard_id);
  const producerById = useMemo(
    () =>
      producers.reduce((acc, producer) => {
        acc[producer.id] = producer;
        return acc;
      }, {}),
    [producers]
  );

  // Filter location options by selected producer
  const availableLocationOrchards = useMemo(() => {
    if (!formData.producer_id) return orchards;
    return orchards.filter(orchard => orchard.producer_id === formData.producer_id);
  }, [orchards, formData.producer_id]);

  const handleProducerChange = (producerId) => {
    const currentOrchard = orchards.find((item) => item.id === formData.orchard_id);
    const shouldKeepOrchard = currentOrchard && currentOrchard.producer_id === producerId;
    setFormData((prev) => ({
      ...prev,
      producer_id: producerId,
      orchard_id: shouldKeepOrchard ? prev.orchard_id : "",
      species_id: shouldKeepOrchard ? prev.species_id : "",
      variety_id: shouldKeepOrchard ? prev.variety_id : "",
      sampler_id: shouldKeepOrchard ? prev.sampler_id : ""
    }));
  };

  const handleOrchardChange = (orchardId) => {
    const orchard = orchards.find((item) => item.id === orchardId);
    setFormData((prev) => ({
      ...prev,
      orchard_id: orchardId,
      producer_id: orchard?.producer_id || prev.producer_id,
      species_id: "",
      variety_id: "",
      sampler_id: orchardId === prev.orchard_id ? prev.sampler_id : ""
    }));
  };

  const selectedProducer = producers.find((item) => item.id === formData.producer_id);

  const producerOptions = useMemo(
    () =>
      producers.map((producer) => ({
        id: producer.id,
        label: producer.name,
        search: producer.name.toLowerCase(),
        selectedMatchValue: producer.name
      })),
    [producers]
  );

  const csgOptions = useMemo(
    () =>
      availableLocationOrchards.map((orchard) => {
        const producerName = producerById[orchard.producer_id]?.name || "";
        const label = `${orchard.csg_code} | ${producerName} | ${orchard.name}`;
        return {
          id: orchard.id,
          label,
          search: `${orchard.csg_code} ${producerName} ${orchard.name}`.toLowerCase(),
          selectedMatchValue: orchard.csg_code || ""
        };
      }),
    [availableLocationOrchards, producerById]
  );

  const orchardOptions = useMemo(
    () =>
      availableLocationOrchards.map((orchard) => {
        const producerName = producerById[orchard.producer_id]?.name || "";
        const label = `${orchard.csg_code} | ${producerName} | ${orchard.name}`;
        return {
          id: orchard.id,
          label,
          search: `${orchard.name} ${orchard.csg_code} ${producerName}`.toLowerCase(),
          selectedMatchValue: orchard.name || ""
        };
      }),
    [availableLocationOrchards, producerById]
  );

  const speciesOptions = useMemo(
    () =>
      species.map((item) => ({
        id: item.id,
        label: item.name,
        search: item.name.toLowerCase(),
        selectedMatchValue: item.name
      })),
    [species]
  );

  // Filter varieties by selected species
  const availableVarieties = useMemo(() => {
    if (!formData.species_id) return varieties;
    return varieties.filter(variety => variety.species_id === formData.species_id);
  }, [varieties, formData.species_id]);

  const varietyOptions = useMemo(
    () =>
      availableVarieties.map((item) => ({
        id: item.id,
        label: item.name,
        search: item.name.toLowerCase(),
        selectedMatchValue: item.name
      })),
    [availableVarieties]
  );

  const selectedSpecies = species.find((item) => item.id === formData.species_id);
  const selectedVariety = availableVarieties.find((item) => item.id === formData.variety_id);
  const sampleTypeOptions = [
    { value: "Huerto", label: t.samplingMethodHuerto },
    { value: "Packing", label: t.samplingMethodPacking }
  ];
  const sampleKindOptions = [
    { value: "Alimento", label: t.sampleKindFood },
    { value: "Superficie", label: t.sampleKindSurface },
    { value: "Agroquímicos", label: t.sampleKindAgrochemicals },
    { value: "Tejido Vegetal", label: t.sampleKindPlantTissue },
    { value: "Agua", label: t.sampleKindWater },
    { value: "Suelo", label: t.sampleKindSoil },
    { value: "Otros", label: t.sampleKindOther }
  ];
  const productionTypeOptions = [
    { value: "Orgánico", label: t.productionOrganic },
    { value: "Convencional", label: t.productionConventional },
    { value: "En transición", label: t.productionTransition }
  ];
  const patternOptions = formData.sample_type === "Packing"
    ? [{ value: "Aleatorio dirigido", label: t.patternDirectedRandom }]
    : [
        { value: "Zig Zag", label: t.patternZigZag },
        { value: "X", label: t.patternX },
        { value: "W", label: t.patternW },
        { value: "Aleatorio dirigido", label: t.patternDirectedRandom }
      ];
  const samplingServiceTypeOptions = [
    { value: "Realizar muestreo completo", label: t.samplingServiceTypeFull },
    { value: "Solo recoger muestra ya tomada", label: t.samplingServiceTypePickupOnly }
  ];
  const samplingStageOptions = [
    { value: "Preventivo", label: t.samplingStagePreventive },
    { value: "Pre-cosecha", label: t.samplingStagePreHarvest },
    { value: "Post-cosecha", label: t.samplingStagePostHarvest },
    { value: "Otro", label: t.other }
  ];

  useEffect(() => {
    if (formData.sample_type === "Packing" && formData.sampling_pattern !== "Aleatorio dirigido") {
      setFormData((prev) => ({ ...prev, sampling_pattern: "Aleatorio dirigido" }));
    }
  }, [formData.sample_type, formData.sampling_pattern]);

  const availableSamplers = samplers;

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const selectedProducer = producers.find(p => p.id === data.producer_id);
      const selectedOrchard = orchards.find(o => o.id === data.orchard_id);
      const selectedSpecies = species.find(s => s.id === data.species_id);
      const selectedVariety = varieties.find(v => v.id === data.variety_id);
      const selectedSampler = samplers.find(s => s.id === data.sampler_id);
      
      const requestData = {
        ...data,
        request_number: `SOL-${Date.now().toString(36).toUpperCase()}`,
        producer_name: selectedProducer?.name || "",
        orchard_name: selectedOrchard?.name || "",
        csg_code: selectedOrchard?.csg_code || "",
        zone: selectedOrchard?.zone || "",
        region: selectedOrchard?.region || "",
        country: selectedOrchard?.country || "",
        latitude: selectedOrchard?.latitude,
        longitude: selectedOrchard?.longitude,
        species_name: selectedSpecies?.name || "",
        variety_name: selectedVariety?.name || "",
        sampler_name: selectedSampler?.full_name || "",
        status: data.sampler_id ? "pending_sampler" : "draft",
        scheduled_date: data.scheduled_date ? format(data.scheduled_date, "yyyy-MM-dd") : null
      };
      
      return createSamplingRequest(requestData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sampling-requests"] });
      toast.success(t.requestCreated);
      navigate(createPageUrl("Dashboard"));
    },
    onError: (error) => {
      toast.error(t.errorCreating);
      console.error(error);
    }
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.producer_id) {
      toast.error(t.selectProducerError);
      return;
    }
    if (!formData.orchard_id) {
      toast.error(t.selectOrchardError);
      return;
    }
    if (!formData.species_id) {
      toast.error(t.selectSpeciesError);
      return;
    }
    if (!formData.variety_id) {
      toast.error(t.selectVarietyError);
      return;
    }
    if (!formData.sample_type) {
      toast.error(t.selectSampleTypeError);
      return;
    }
    if (!formData.sample_kind) {
      toast.error(t.selectSampleKindError);
      return;
    }
    if (!formData.production_type) {
      toast.error(t.selectProductionTypeError);
      return;
    }
    if (!formData.sampling_pattern) {
      toast.error(t.selectSamplingPatternError);
      return;
    }
    if (!formData.sampling_service_type) {
      toast.error(t.selectSamplingServiceTypeError);
      return;
    }
    if (!formData.sampling_stage) {
      toast.error(t.selectSamplingStageError);
      return;
    }
    if (formData.sampling_stage === "Otro" && !formData.sampling_stage_other.trim()) {
      toast.error(t.enterSamplingStageOtherError);
      return;
    }
    if (!formData.scheduled_date) {
      toast.error(t.selectDateError);
      return;
    }
    createMutation.mutate(formData);
  };

  const handleSaveDraft = () => {
    if (!formData.orchard_id) {
      toast.error(t.selectOrchardToDraft);
      return;
    }
    createMutation.mutate({ ...formData, sampler_id: "" });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <Link 
            to={createPageUrl("Dashboard")}
            className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            {t.backToDashboard}
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {t.newRequestTitle}
          </h1>
          <p className="text-slate-500 mt-1">
            {t.newRequestSubtitle}
          </p>
        </motion.div>

        <form onSubmit={handleSubmit}>
          <div className="space-y-6">
            {/* Producer & Orchard Selection */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <MapPin className="w-5 h-5 text-emerald-600" />
                    {t.samplingLocation}
                  </CardTitle>
                  <CardDescription>
                    {t.selectOrchard}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <SearchableDropdown
                    label={`${t.csgCode} *`}
                    selectedLabel={selectedOrchard?.csg_code || ""}
                    onSelect={(option) => handleOrchardChange(option.id)}
                    onClear={() => {
                      setFormData((prev) => ({ ...prev, orchard_id: "", species_id: "", variety_id: "", sampler_id: "" }));
                    }}
                    options={csgOptions}
                    placeholder={t.selectCsg}
                    emptyText={language === "es" ? "Sin resultados" : "No results"}
                  />

                  <SearchableDropdown
                    label={`${t.producer} *`}
                    selectedLabel={selectedProducer?.name || ""}
                    onSelect={(option) => handleProducerChange(option.id)}
                    onClear={() => {
                      setFormData((prev) => ({
                        ...prev,
                        producer_id: "",
                        orchard_id: "",
                        species_id: "",
                        variety_id: "",
                        sampler_id: ""
                      }));
                    }}
                    options={producerOptions}
                    placeholder={t.selectProducer}
                    emptyText={language === "es" ? "Sin resultados" : "No results"}
                  />

                  <SearchableDropdown
                    label={`${t.orchard} *`}
                    selectedLabel={selectedOrchard?.name || ""}
                    onSelect={(option) => handleOrchardChange(option.id)}
                    onClear={() => {
                      setFormData((prev) => ({ ...prev, orchard_id: "", species_id: "", variety_id: "", sampler_id: "" }));
                    }}
                    options={orchardOptions}
                    placeholder={t.selectAnOrchard}
                    emptyText={language === "es" ? "Sin resultados" : "No results"}
                  />

                  <div>
                    <Label>{t.countryLabel}</Label>
                    <Input
                      value={selectedOrchard?.country || t.notSpecified}
                      readOnly
                      className="mt-1.5"
                    />
                  </div>

                  <div>
                    <Label>{t.region}</Label>
                    <Input
                      value={selectedOrchard?.region || t.notSpecified}
                      readOnly
                      className="mt-1.5"
                    />
                  </div>

                </CardContent>
              </Card>
            </motion.div>

            {/* Species & Variety */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <FileText className="w-5 h-5 text-emerald-600" />
                    {t.species} / {t.variety}
                  </CardTitle>
                  <CardDescription>
                    {language === "es" ? "Define la especie y variedad a muestrear" : "Define species and variety to sample"}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label>{t.species} *</Label>
                      <SearchableDropdown
                        label={null}
                        selectedLabel={selectedSpecies?.name || ""}
                        onSelect={(option) =>
                          setFormData((prev) => ({ ...prev, species_id: option.id, variety_id: "" }))
                        }
                        onClear={() =>
                          setFormData((prev) => ({ ...prev, species_id: "", variety_id: "" }))
                        }
                        options={speciesOptions}
                        placeholder={formData.orchard_id ? t.selectSpecies : t.selectOrchardFirst}
                        emptyText={language === "es" ? "Sin resultados" : "No results"}
                        disabled={!formData.orchard_id}
                      />
                    </div>
                    <div>
                      <Label>{t.variety} *</Label>
                      <SearchableDropdown
                        label={null}
                        selectedLabel={selectedVariety?.name || ""}
                        onSelect={(option) => setFormData((prev) => ({ ...prev, variety_id: option.id }))}
                        onClear={() => setFormData((prev) => ({ ...prev, variety_id: "" }))}
                        options={varietyOptions}
                        placeholder={formData.species_id ? t.selectVariety : t.selectSpeciesFirst}
                        emptyText={language === "es" ? "Sin resultados" : "No results"}
                        disabled={!formData.species_id}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Scheduling */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <CalendarIcon className="w-5 h-5 text-emerald-600" />
                    {t.scheduling}
                  </CardTitle>
                  <CardDescription>
                    {t.schedulingDescription}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label>{t.scheduledDateLabel} *</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={cn(
                              "w-full justify-start text-left font-normal mt-1.5",
                              !formData.scheduled_date && "text-slate-500"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {formData.scheduled_date ? (
                              format(formData.scheduled_date, "PPP", { locale: dateLocale })
                            ) : (
                              t.selectDate
                            )}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={formData.scheduled_date}
                            onSelect={(date) => setFormData({ ...formData, scheduled_date: date })}
                            locale={dateLocale}
                            disabled={isBeforeToday}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div>
                      <Label htmlFor="time">{t.preferredTime}</Label>
                      <Input
                        id="time"
                        type="time"
                        value={formData.scheduled_time}
                        onChange={(e) => setFormData({ ...formData, scheduled_time: e.target.value })}
                        className="mt-1.5"
                      />
                    </div>
                    <div>
                      <Label>{t.priorityLabel}</Label>
                      <Select
                        value={formData.priority}
                        onValueChange={(value) => setFormData({ ...formData, priority: value })}
                      >
                        <SelectTrigger className="mt-1.5">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {priorityOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{t.sampleType} *</Label>
                      <Select
                        value={formData.sample_type}
                        onValueChange={(value) =>
                          setFormData((prev) => ({
                            ...prev,
                            sample_type: value,
                            sampling_pattern: value === "Packing" ? "Aleatorio dirigido" : prev.sampling_pattern
                          }))
                        }
                      >
                        <SelectTrigger className="mt-1.5">
                          <SelectValue placeholder={t.selectType} />
                        </SelectTrigger>
                        <SelectContent>
                          {sampleTypeOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{t.samplingServiceType} *</Label>
                      <Select
                        value={formData.sampling_service_type}
                        onValueChange={(value) => setFormData({ ...formData, sampling_service_type: value })}
                      >
                        <SelectTrigger className="mt-1.5">
                          <SelectValue placeholder={t.selectSamplingServiceType} />
                        </SelectTrigger>
                        <SelectContent>
                          {samplingServiceTypeOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{t.productionType} *</Label>
                      <Select
                        value={formData.production_type}
                        onValueChange={(value) => setFormData({ ...formData, production_type: value })}
                      >
                        <SelectTrigger className="mt-1.5">
                          <SelectValue placeholder={t.selectProductionType} />
                        </SelectTrigger>
                        <SelectContent>
                          {productionTypeOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{t.sampleKind} *</Label>
                      <Select
                        value={formData.sample_kind}
                        onValueChange={(value) => setFormData({ ...formData, sample_kind: value })}
                      >
                        <SelectTrigger className="mt-1.5">
                          <SelectValue placeholder={t.selectSampleKind} />
                        </SelectTrigger>
                        <SelectContent>
                          {sampleKindOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{t.samplingPattern} *</Label>
                      <Select
                        value={formData.sampling_pattern}
                        onValueChange={(value) => setFormData({ ...formData, sampling_pattern: value })}
                        disabled={!formData.sample_type || formData.sample_type === "Packing"}
                      >
                        <SelectTrigger className="mt-1.5">
                          <SelectValue
                            placeholder={
                              formData.sample_type
                                ? t.selectSamplingPattern
                                : t.selectType
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {patternOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{t.samplingStage} *</Label>
                      <Select
                        value={formData.sampling_stage}
                        onValueChange={(value) =>
                          setFormData((prev) => ({
                            ...prev,
                            sampling_stage: value,
                            sampling_stage_other: value === "Otro" ? prev.sampling_stage_other : ""
                          }))
                        }
                      >
                        <SelectTrigger className="mt-1.5">
                          <SelectValue placeholder={t.selectSamplingStage} />
                        </SelectTrigger>
                        <SelectContent>
                          {samplingStageOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {formData.sampling_stage === "Otro" ? (
                      <div className="sm:col-span-2">
                        <Label>{t.samplingStageOther} *</Label>
                        <Input
                          value={formData.sampling_stage_other}
                          onChange={(e) => setFormData({ ...formData, sampling_stage_other: e.target.value })}
                          className="mt-1.5"
                          placeholder={t.samplingStageOtherPlaceholder}
                        />
                      </div>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Sampler Assignment */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <User className="w-5 h-5 text-emerald-600" />
                    {t.samplerAssignment}
                  </CardTitle>
                  <CardDescription>
                    {t.samplerDescription}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Label>{t.sampler}</Label>
                  <Select
                    value={formData.sampler_id}
                    onValueChange={(value) => setFormData({ ...formData, sampler_id: value })}
                    disabled={!selectedOrchard}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue placeholder={selectedOrchard ? t.unassigned : t.selectOrchardFirst} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableSamplers.length === 0 ? (
                        <div className="px-2 py-3 text-sm text-slate-500 text-center">
                          {t.noSamplersInZone.replace(
                            "{{zone}}",
                            (selectedOrchard?.zone && (t[selectedOrchard.zone] || selectedOrchard.zone)) ||
                              selectedOrchard?.region ||
                              "-"
                          )}
                        </div>
                      ) : (
                        availableSamplers.map(sampler => (
                          <SelectItem key={sampler.id} value={sampler.id}>
                            <div className="flex items-center gap-2">
                              <span>{sampler.full_name}</span>
                              <span className="text-slate-400 text-sm">
                                ({(sampler.zones?.length ? sampler.zones : sampler.regions || []).join(", ") || "-"})
                              </span>
                            </div>
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            </motion.div>

            {/* Notes */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <FileText className="w-5 h-5 text-emerald-600" />
                    {t.additionalNotes}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Textarea
                    placeholder={t.notesPlaceholder}
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={4}
                  />
                </CardContent>
              </Card>
            </motion.div>

            {/* Actions */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="flex flex-col sm:flex-row gap-3 justify-end pt-4"
            >
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveDraft}
                disabled={createMutation.isPending}
                className="gap-2"
              >
                <Save className="w-4 h-4" />
                {t.saveDraft}
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending}
                className="gap-2 bg-emerald-600 hover:bg-emerald-700"
              >
                {createMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {t.createRequest}
              </Button>
            </motion.div>
          </div>
        </form>
      </div>
    </div>
  );
}
