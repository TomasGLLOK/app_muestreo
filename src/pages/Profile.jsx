import { User, Mail, Building2, Shield } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/components/LanguageContext";
import { useTranslations } from "@/components/translations";

export default function Profile() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const t = useTranslations(language);

  const displayName = user?.full_name || user?.fullName || user?.name || "-";
  const email = user?.email || "-";
  const role = user?.role || "-";
  const organization = user?.organization_name || user?.organizationName || "-";
  const country = user?.country || "-";

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mb-6">
          {t.myProfile}
        </h1>

        <Card>
          <CardHeader>
            <CardTitle>{t.userInfo}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3 text-slate-700">
              <User className="w-4 h-4 text-slate-400" />
              <span className="font-medium">{displayName}</span>
            </div>
            <div className="flex items-center gap-3 text-slate-700">
              <Mail className="w-4 h-4 text-slate-400" />
              <span>{email}</span>
            </div>
            <div className="flex items-center gap-3 text-slate-700">
              <Shield className="w-4 h-4 text-slate-400" />
              <span>{role}</span>
            </div>
            <div className="flex items-center gap-3 text-slate-700">
              <Building2 className="w-4 h-4 text-slate-400" />
              <span>{organization}</span>
            </div>
            <div className="flex items-center gap-3 text-slate-700">
              <Building2 className="w-4 h-4 text-slate-400" />
              <span>{t.countryLabel}: {country}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
