export const translations = {
  es: {
    // Layout & Navigation
    appName: "Muestreos",
    appSubtitle: "Portal de Control",
    dashboard: "Dashboard",
    calendar: "Calendario",
    newRequest: "Nueva Solicitud",
    results: "Resultados",
    profile: "Perfil",
    myProfile: "Mi Perfil",
    userInfo: "Información de Usuario",
    countryLabel: "País",
    
    // Dashboard
    dashboardTitle: "Portal de Muestreos",
    dashboardSubtitle: "Control operativo de solicitudes de muestreo",
    refresh: "Actualizar",
    
    // Stats Cards
    totalRequests: "Total Solicitudes",
    draftRequests: "En Borrador",
    assignedRequests: "Asignadas",
    inProgressRequests: "En Ejecución",
    completedRequests: "Completadas",
    withIncidents: "Con Incidencias",
    
    // Request Table
    upcomingCritical: "Solicitudes Próximas y Críticas",
    requestNumber: "Solicitud",
    status: "Estado",
    location: "Ubicación",
    assignedTo: "Asignado a",
    scheduledDate: "Fecha Programada",
    noRequests: "No hay solicitudes",
    viewDetails: "Ver detalles",
    
    // Status
    draft: "Borrador",
    assigned: "Asignada",
    inProgress: "En ejecución",
    completed: "Completada",
    withIncidents: "Con incidencias",
    
    // Priority
    low: "Baja",
    medium: "Media",
    high: "Alta",
    critical: "Crítica",
    
    // Date alerts
    overdue: "Vencida",
    today: "Hoy",
    tomorrow: "Mañana",
    inDays: "En {{days}} días",
    
    // Map
    samplingMap: "Mapa de Muestreos",
    loadingMap: "Cargando mapa...",
    zone: "Zona",
    priority: "Prioridad",
    
    // Sampler Workload
    samplerWorkload: "Carga de Trabajo por Muestreador",
    noSamplers: "No hay muestreadores disponibles",
    activeRequests: "solicitudes activas",
    
    // Alerts Panel
    alertsNotifications: "Alertas y Notificaciones",
    noAlerts: "No hay alertas activas",
    expiringCertification: "Certificación por vencer",
    unassignedRequest: "Solicitud sin asignar",
    overdueRequest: "Solicitud vencida",
    requestWithIncident: "Solicitud con incidencia",
    actions: "Acciones",
    exportResults: "Exportar Resultados",
    resultsTitle: "Resultados de Solicitudes",
    resultsSubtitle: "Revisa solicitudes y exporta resultados finalizados en PDF",
    resultsTableTitle: "Listado de Solicitudes",
    
    // Filters
    search: "Buscar por CSG, huerto o solicitud...",
    dateRange: "Rango de fechas",
    allZones: "Todas las zonas",
    allCountries: "Todos los países",
    allStatus: "Todos los estados",
    allSamplers: "Todos los muestreadores",
    activeFilters: "filtros activos",
    clearFilters: "Limpiar filtros",
    
    // Zones
    Norte: "Norte",
    Sur: "Sur",
    Centro: "Centro",
    Occidente: "Occidente",
    Oriente: "Oriente",
    
    // New Request
    backToDashboard: "Volver al Dashboard",
    newRequestTitle: "Nueva Solicitud de Muestreo",
    newRequestSubtitle: "Completa la información para crear una nueva solicitud",
    
    // Form sections
    samplingLocation: "Ubicación del Muestreo",
    selectOrchard: "Selecciona el huerto donde se realizará el muestreo",
    producer: "Productor",
    csgCode: "Código CSG",
    selectCsg: "Selecciona un código CSG",
    selectProducer: "Selecciona un productor",
    selectProducerFirst: "Selecciona primero un productor",
    orchard: "Huerto",
    region: "Región",
    selectAnOrchard: "Selecciona un huerto",
    species: "Especie",
    selectSpecies: "Selecciona una especie",
    selectSpeciesFirst: "Selecciona primero una especie",
    variety: "Variedad",
    selectVariety: "Selecciona una variedad",
    
    scheduling: "Programación",
    schedulingDescription: "Define cuándo se debe realizar el muestreo",
    scheduledDateLabel: "Fecha programada",
    selectDate: "Selecciona una fecha",
    preferredTime: "Hora preferida",
    priorityLabel: "Prioridad",
    sampleType: "Método de muestreo",
    selectType: "Selecciona tipo",
    samplingServiceType: "Tipo de muestreo",
    selectSamplingServiceType: "Selecciona tipo de muestreo",
    samplingServiceTypeFull: "Realizar muestreo completo",
    samplingServiceTypePickupOnly: "Solo recoger muestra ya tomada",
    samplingStage: "Etapa del muestreo",
    selectSamplingStage: "Selecciona etapa del muestreo",
    samplingStagePreventive: "Preventivo",
    samplingStagePreHarvest: "Pre-cosecha",
    samplingStagePostHarvest: "Post-cosecha",
    samplingStageOther: "Detalle de etapa",
    samplingStageOtherPlaceholder: "Escribe la etapa del muestreo",
    other: "Otro",
    sampleKind: "Tipo de Muestra",
    selectSampleKind: "Selecciona tipo de muestra",
    productionType: "Sistema productivo",
    selectProductionType: "Selecciona sistema productivo",
    samplingPattern: "Patrón de Muestreo",
    selectSamplingPattern: "Selecciona patrón de muestreo",
    samplingMethodHuerto: "Huerto",
    samplingMethodPacking: "Packing",
    productionOrganic: "Orgánico",
    productionConventional: "Convencional",
    productionTransition: "En transición",
    patternZigZag: "Zig Zag",
    patternX: "X",
    patternW: "W",
    patternDirectedRandom: "Aleatorio dirigido",
    sampleKindFood: "Alimento",
    sampleKindSurface: "Superficie",
    sampleKindAgrochemicals: "Agroquímicos",
    sampleKindPlantTissue: "Tejido Vegetal",
    sampleKindWater: "Agua",
    sampleKindSoil: "Suelo",
    sampleKindOther: "Otros",
    
    samplerAssignment: "Asignación de Muestreador",
    samplerDescription: "Asigna un muestreador o deja en blanco para asignar después",
    sampler: "Muestreador",
    unassigned: "Sin asignar (borrador)",
    selectOrchardFirst: "Selecciona primero un huerto",
    noSamplersAvailable: "No hay muestreadores disponibles en la zona",
    noSamplersInZone: "No hay muestreadores disponibles en la zona {{zone}}",
    
    additionalNotes: "Notas Adicionales",
    notesPlaceholder: "Instrucciones especiales, observaciones, etc.",
    
    // Sample types
    soil: "Suelo",
    water: "Agua",
    plant: "Planta",
    fruit: "Fruto",
    leaf: "Hoja",
    pest: "Plagas",
    
    // Actions
    saveDraft: "Guardar borrador",
    createRequest: "Crear solicitud",
    cancel: "Cancelar",
    
    // Messages
    requestCreated: "Solicitud creada exitosamente",
    errorCreating: "Error al crear la solicitud",
    selectProducerError: "Selecciona un productor",
    selectOrchardError: "Selecciona un huerto",
    selectSpeciesError: "Selecciona una especie",
    selectVarietyError: "Selecciona una variedad",
    selectSampleTypeError: "Selecciona un tipo de muestreo",
    selectSampleKindError: "Selecciona tipo de muestra",
    selectProductionTypeError: "Selecciona sistema productivo",
    selectSamplingPatternError: "Selecciona patrón de muestreo",
    selectSamplingServiceTypeError: "Selecciona tipo de muestreo",
    selectSamplingStageError: "Selecciona etapa del muestreo",
    enterSamplingStageOtherError: "Completa el detalle de la etapa",
    selectDateError: "Selecciona una fecha programada",
    selectOrchardToDraft: "Selecciona un huerto para guardar el borrador",
    noRequestId: "No se recibió un ID de solicitud.",
    loadingRequest: "Cargando solicitud...",
    loadRequestError: "No fue posible cargar la solicitud.",
    deleteRequest: "Eliminar solicitud",
    deletingRequest: "Eliminando...",
    deleteRequestConfirm: "¿Seguro que deseas eliminar esta solicitud?",
    requestDeleted: "Solicitud eliminada",
    errorDeletingRequest: "No fue posible eliminar la solicitud.",
    noOrchard: "Sin huerto",
    noSamplerAssigned: "Sin asignar",
    noDate: "Sin fecha",
    
    // Calendar
    calendarTitle: "Calendario de Muestreos",
    calendarSubtitle: "Vista mensual de solicitudes programadas",
    goToToday: "Ir a hoy",
    noRequestsOnDate: "No hay solicitudes para esta fecha",
    requestsForDate: "Solicitudes para",
    
    // Orchard details
    csg: "CSG",
    owner: "Propietario",
    crop: "Cultivo",
    notSpecified: "No especificado",
    
    // Days of week
    sun: "Dom",
    mon: "Lun",
    tue: "Mar",
    wed: "Mié",
    thu: "Jue",
    fri: "Vie",
    sat: "Sáb"
  },
  
  en: {
    // Layout & Navigation
    appName: "Sampling",
    appSubtitle: "Control Portal",
    dashboard: "Dashboard",
    calendar: "Calendar",
    newRequest: "New Request",
    results: "Results",
    profile: "Profile",
    myProfile: "My Profile",
    userInfo: "User Information",
    countryLabel: "Country",
    
    // Dashboard
    dashboardTitle: "Sampling Portal",
    dashboardSubtitle: "Operational control of sampling requests",
    refresh: "Refresh",
    
    // Stats Cards
    totalRequests: "Total Requests",
    draftRequests: "Draft",
    assignedRequests: "Assigned",
    inProgressRequests: "In Progress",
    completedRequests: "Completed",
    withIncidents: "With Incidents",
    
    // Request Table
    upcomingCritical: "Upcoming & Critical Requests",
    requestNumber: "Request",
    status: "Status",
    location: "Location",
    assignedTo: "Assigned to",
    scheduledDate: "Scheduled Date",
    noRequests: "No requests",
    viewDetails: "View details",
    
    // Status
    draft: "Draft",
    assigned: "Assigned",
    inProgress: "In progress",
    completed: "Completed",
    withIncidents: "With incidents",
    
    // Priority
    low: "Low",
    medium: "Medium",
    high: "High",
    critical: "Critical",
    
    // Date alerts
    overdue: "Overdue",
    today: "Today",
    tomorrow: "Tomorrow",
    inDays: "In {{days}} days",
    
    // Map
    samplingMap: "Sampling Map",
    loadingMap: "Loading map...",
    zone: "Zone",
    priority: "Priority",
    
    // Sampler Workload
    samplerWorkload: "Sampler Workload",
    noSamplers: "No samplers available",
    activeRequests: "active requests",
    
    // Alerts Panel
    alertsNotifications: "Alerts & Notifications",
    noAlerts: "No active alerts",
    expiringCertification: "Expiring certification",
    unassignedRequest: "Unassigned request",
    overdueRequest: "Overdue request",
    requestWithIncident: "Request with incident",
    actions: "Actions",
    exportResults: "Export Results",
    resultsTitle: "Request Results",
    resultsSubtitle: "Review requests and export completed results as PDF",
    resultsTableTitle: "Requests List",
    
    // Filters
    search: "Search by CSG, orchard or request...",
    dateRange: "Date range",
    allZones: "All zones",
    allCountries: "All countries",
    allStatus: "All status",
    allSamplers: "All samplers",
    activeFilters: "active filters",
    clearFilters: "Clear filters",
    
    // Zones
    Norte: "North",
    Sur: "South",
    Centro: "Center",
    Occidente: "West",
    Oriente: "East",
    
    // New Request
    backToDashboard: "Back to Dashboard",
    newRequestTitle: "New Sampling Request",
    newRequestSubtitle: "Complete the information to create a new request",
    
    // Form sections
    samplingLocation: "Sampling Location",
    selectOrchard: "Select the orchard where sampling will be performed",
    producer: "Producer",
    csgCode: "CSG Code",
    selectCsg: "Select a CSG code",
    selectProducer: "Select a producer",
    selectProducerFirst: "Select a producer first",
    orchard: "Orchard",
    region: "Region",
    selectAnOrchard: "Select an orchard",
    species: "Species",
    selectSpecies: "Select a species",
    selectSpeciesFirst: "Select a species first",
    variety: "Variety",
    selectVariety: "Select a variety",
    
    scheduling: "Scheduling",
    schedulingDescription: "Define when sampling should be performed",
    scheduledDateLabel: "Scheduled date",
    selectDate: "Select a date",
    preferredTime: "Preferred time",
    priorityLabel: "Priority",
    sampleType: "Sampling Method",
    selectType: "Select type",
    samplingServiceType: "Sampling Type",
    selectSamplingServiceType: "Select sampling type",
    samplingServiceTypeFull: "Perform full sampling",
    samplingServiceTypePickupOnly: "Only collect already taken sample",
    samplingStage: "Sampling Stage",
    selectSamplingStage: "Select sampling stage",
    samplingStagePreventive: "Preventive",
    samplingStagePreHarvest: "Pre-harvest",
    samplingStagePostHarvest: "Post-harvest",
    samplingStageOther: "Stage detail",
    samplingStageOtherPlaceholder: "Write the sampling stage",
    other: "Other",
    sampleKind: "Sample Type",
    selectSampleKind: "Select sample type",
    productionType: "Production system",
    selectProductionType: "Select production system",
    samplingPattern: "Sampling pattern",
    selectSamplingPattern: "Select sampling pattern",
    samplingMethodHuerto: "Orchard",
    samplingMethodPacking: "Packing",
    productionOrganic: "Organic",
    productionConventional: "Conventional",
    productionTransition: "In transition",
    patternZigZag: "Zig Zag",
    patternX: "X",
    patternW: "W",
    patternDirectedRandom: "Directed random",
    sampleKindFood: "Food",
    sampleKindSurface: "Surface",
    sampleKindAgrochemicals: "Agrochemicals",
    sampleKindPlantTissue: "Plant tissue",
    sampleKindWater: "Water",
    sampleKindSoil: "Soil",
    sampleKindOther: "Other",
    
    samplerAssignment: "Sampler Assignment",
    samplerDescription: "Assign a sampler or leave blank to assign later",
    sampler: "Sampler",
    unassigned: "Unassigned (draft)",
    selectOrchardFirst: "Select an orchard first",
    noSamplersAvailable: "No samplers available in zone",
    noSamplersInZone: "No samplers available in zone {{zone}}",
    
    additionalNotes: "Additional Notes",
    notesPlaceholder: "Special instructions, observations, etc.",
    
    // Sample types
    soil: "Soil",
    water: "Water",
    plant: "Plant",
    fruit: "Fruit",
    leaf: "Leaf",
    pest: "Pest",
    
    // Actions
    saveDraft: "Save draft",
    createRequest: "Create request",
    cancel: "Cancel",
    
    // Messages
    requestCreated: "Request created successfully",
    errorCreating: "Error creating request",
    selectProducerError: "Select a producer",
    selectOrchardError: "Select an orchard",
    selectSpeciesError: "Select a species",
    selectVarietyError: "Select a variety",
    selectSampleTypeError: "Select a sample type",
    selectSampleKindError: "Select sample type",
    selectProductionTypeError: "Select production system",
    selectSamplingPatternError: "Select sampling pattern",
    selectSamplingServiceTypeError: "Select sampling type",
    selectSamplingStageError: "Select sampling stage",
    enterSamplingStageOtherError: "Enter the sampling stage detail",
    selectDateError: "Select a scheduled date",
    selectOrchardToDraft: "Select an orchard to save draft",
    noRequestId: "No request ID was provided.",
    loadingRequest: "Loading request...",
    loadRequestError: "Could not load the request.",
    deleteRequest: "Delete request",
    deletingRequest: "Deleting...",
    deleteRequestConfirm: "Are you sure you want to delete this request?",
    requestDeleted: "Request deleted",
    errorDeletingRequest: "Could not delete request.",
    noOrchard: "No orchard",
    noSamplerAssigned: "Unassigned",
    noDate: "No date",
    
    // Calendar
    calendarTitle: "Sampling Calendar",
    calendarSubtitle: "Monthly view of scheduled requests",
    goToToday: "Go to today",
    noRequestsOnDate: "No requests for this date",
    requestsForDate: "Requests for",
    
    // Orchard details
    csg: "CSG",
    owner: "Owner",
    crop: "Crop",
    notSpecified: "Not specified",
    
    // Days of week
    sun: "Sun",
    mon: "Mon",
    tue: "Tue",
    wed: "Wed",
    thu: "Thu",
    fri: "Fri",
    sat: "Sat"
  }
};

export const useTranslations = (language) => {
  return translations[language] || translations.es;
};
