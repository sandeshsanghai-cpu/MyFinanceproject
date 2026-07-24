import { useEffect, useState, useRef } from "react";
import { API, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Upload, Save, ImageIcon, Trash2, Building2 } from "lucide-react";

export default function BusinessProfile() {
  const [profile, setProfile] = useState({ name: "", address: "", phone: "", email: "", logo_data_url: null });
  const [saving, setSaving] = useState(false);
  const fileRef = useRef();

  const load = async () => {
    const { data } = await API.get("/business-profile");
    setProfile(data);
  };
  useEffect(() => { load(); }, []);

  const onFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please pick an image file");
      return;
    }
    if (file.size > 250_000) {
      toast.error("Logo must be under 250 KB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setProfile((p) => ({ ...p, logo_data_url: reader.result }));
    reader.readAsDataURL(file);
  };

  const clearLogo = () => setProfile((p) => ({ ...p, logo_data_url: "" }));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await API.put("/business-profile", profile);
      setProfile(data);
      toast.success("Business profile saved");
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-[900px]">
      <PageHeader
        title="Business Profile"
        subtitle="Company details and logo used on the Daily Sheet, PDF and reports"
        actions={
          <Button onClick={save} disabled={saving} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-profile-btn">
            <Save className="w-4 h-4 mr-1" /> Save
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Logo */}
        <div className="bg-white border border-zinc-200 rounded-md p-6">
          <div className="text-xs uppercase tracking-widest text-zinc-500 mb-3">Logo</div>
          <div className="aspect-square rounded-md border border-dashed border-zinc-300 bg-zinc-50 grid place-items-center overflow-hidden">
            {profile.logo_data_url ? (
              <img src={profile.logo_data_url} alt="Logo" className="w-full h-full object-contain" data-testid="logo-preview" />
            ) : (
              <div className="text-center text-zinc-400">
                <ImageIcon className="w-8 h-8 mx-auto mb-2" strokeWidth={1.5} />
                <div className="text-xs">No logo uploaded</div>
              </div>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
            data-testid="logo-file-input"
          />
          <div className="flex gap-2 mt-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => fileRef.current?.click()}
              data-testid="upload-logo-btn"
            >
              <Upload className="w-4 h-4 mr-1" /> Upload
            </Button>
            {profile.logo_data_url && (
              <Button
                type="button"
                variant="outline"
                onClick={clearLogo}
                data-testid="remove-logo-btn"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
          <div className="text-xs text-zinc-500 mt-2">
            PNG or JPG, up to 250 KB. Square works best.
          </div>
        </div>

        {/* Details */}
        <div className="bg-white border border-zinc-200 rounded-md p-6 lg:col-span-2">
          <div className="flex items-center gap-2 mb-4">
            <Building2 className="w-4 h-4 text-zinc-500" />
            <div className="text-xs uppercase tracking-widest text-zinc-500">Company Details</div>
          </div>
          <div className="space-y-4">
            <div>
              <Label>Business Name *</Label>
              <Input
                value={profile.name || ""}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                placeholder="e.g. Rakesh Traders Pvt. Ltd."
                data-testid="profile-name-input"
              />
            </div>
            <div>
              <Label>Address</Label>
              <Textarea
                rows={3}
                value={profile.address || ""}
                onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                placeholder="Full address printed on the sheet"
                data-testid="profile-address-input"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Phone</Label>
                <Input
                  value={profile.phone || ""}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  placeholder="+91 98xxxxxxxx"
                  data-testid="profile-phone-input"
                />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  value={profile.email || ""}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  placeholder="ops@company.com"
                  data-testid="profile-email-input"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
