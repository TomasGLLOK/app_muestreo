import { motion } from "framer-motion";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { User, MapPin } from "lucide-react";
import { useTranslations } from "@/components/translations";

export default function SamplerWorkload({ samplers, requests, language = 'es' }) {
  const t = useTranslations(language);
  
  // Calculate workload per sampler
  const workloadData = samplers.map(sampler => {
    const samplerRequests = requests.filter(r => r.sampler_id === sampler.id);
    const assigned = samplerRequests.filter(r => r.status === "assigned").length;
    const inProgress = samplerRequests.filter(r => r.status === "in_progress").length;
    const completed = samplerRequests.filter(r => r.status === "completed").length;
    const total = samplerRequests.length;
    
    const requestRegions = Array.from(
      new Set(
        samplerRequests
          .map((r) => (r.region || "").trim())
          .filter(Boolean)
      )
    );
    const fallbackZones = Array.from(
      new Set(
        samplerRequests
          .map((r) => (r.zone || "").trim())
          .filter(Boolean)
          .filter((zone) => !["Norte", "Sur", "Centro", "Oriente", "Poniente"].includes(zone))
      )
    );
    const displayRegions =
      (sampler.regions?.filter(Boolean) || []).length > 0
        ? sampler.regions.filter(Boolean)
        : requestRegions.length > 0
          ? requestRegions
          : fallbackZones;

    return {
      ...sampler,
      assigned,
      inProgress,
      completed,
      total,
      activeLoad: assigned + inProgress,
      displayRegions
    };
  }).sort((a, b) => b.activeLoad - a.activeLoad);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.4 }}
      className="bg-white rounded-2xl border border-slate-100 overflow-hidden"
    >
      <div className="p-5 border-b border-slate-100">
        <h3 className="text-lg font-semibold text-slate-900">{t.samplerWorkload}</h3>
        <p className="text-sm text-slate-500 mt-1">
          {language === 'es' ? 'Solicitudes asignadas y en curso' : 'Assigned and in-progress requests'}
        </p>
      </div>
      <div className="divide-y divide-slate-50">
        {workloadData.length === 0 ? (
          <div className="p-8 text-center">
            <User className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500">{t.noSamplers}</p>
          </div>
        ) : (
          workloadData.map((sampler, index) => (
            <motion.div
              key={sampler.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05 }}
              className="p-4 hover:bg-slate-50/50 transition-colors"
            >
              <div className="flex items-center gap-4">
                <Avatar className="h-10 w-10 border-2 border-white shadow-sm">
                  <AvatarImage src={sampler.photo_url} />
                  <AvatarFallback className="bg-slate-100 text-slate-600 font-medium">
                    {sampler.full_name?.split(" ").map(n => n[0]).join("").slice(0, 2)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium text-slate-900 truncate">
                      {sampler.full_name}
                    </span>
                    {sampler.status === "inactive" && (
                      <Badge variant="outline" className="text-xs text-slate-500">
                        {language === 'es' ? 'Inactivo' : 'Inactive'}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <MapPin className="w-3 h-3" />
                    {sampler.displayRegions?.join(", ") || (language === 'es' ? 'Sin regiones' : 'No regions')}
                  </div>
                </div>
                  <div className="flex items-end gap-3">
                  <div className="text-center">
                    <div className="text-sm text-blue-600 font-semibold">{sampler.assigned}</div>
                    <div className="text-xs text-slate-400 mt-0.5 whitespace-nowrap">
                      {language === 'es' ? 'Asig.' : 'Assig.'}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm text-amber-600 font-semibold">{sampler.inProgress}</div>
                    <div className="text-xs text-slate-400 mt-0.5 whitespace-nowrap">
                      {language === 'es' ? 'Curso' : 'Prog.'}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm text-green-600 font-semibold">{sampler.completed}</div>
                    <div className="text-xs text-slate-400 mt-0.5 whitespace-nowrap">
                      {language === 'es' ? 'Compl.' : 'Comp.'}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ))
        )}
      </div>
      <div className="p-4 bg-slate-50/50 border-t border-slate-100">
        <div className="flex items-center justify-center gap-6 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span className="text-slate-600">{t.assigned}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span className="text-slate-600">{t.inProgress}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-slate-600">{t.completed}</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
