import { useEffect, useState } from "react";
import { API, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Save, MessageCircle, Clock, Loader2 } from "lucide-react";

export default function Notifications() {
  const [prefs, setPrefs] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = async () => {
    const { data } = await API.get("/notifications/me");
    setPrefs(data);
  };
  useEffect(() => { load(); }, []);

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await API.put("/notifications/me", prefs);
      setPrefs(data);
      toast.success("Notification preferences saved");
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setSaving(false);
    }
  };

  const testNow = async () => {
    if (!prefs?.whatsapp_number) {
      toast.error("Save a WhatsApp number first");
      return;
    }
    setTesting(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data } = await API.post("/whatsapp/share-daily", { date: today, to_number: prefs.whatsapp_number });
      if (data.sent) toast.success("Test message sent");
      else toast.message(data.reason || "Preview only (Meta credentials not configured)");
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setTesting(false);
    }
  };

  if (!prefs) {
    return (
      <div className="p-8 grid place-items-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-[900px]">
      <PageHeader
        title="My Notifications"
        subtitle="Choose when and where your daily summary is sent"
        actions={
          <Button onClick={save} disabled={saving} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-notif-btn">
            <Save className="w-4 h-4 mr-1" /> Save
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6">
        {/* WhatsApp */}
        <div className="bg-white border border-zinc-200 rounded-md p-6">
          <div className="flex items-center gap-2 mb-4">
            <MessageCircle className="w-4 h-4 text-[#25D366]" />
            <div className="font-heading font-semibold text-zinc-950">WhatsApp Daily Summary</div>
          </div>
          <div className="space-y-4">
            <div>
              <Label>Your WhatsApp Number (with country code)</Label>
              <Input
                value={prefs.whatsapp_number || ""}
                onChange={(e) => setPrefs({ ...prefs, whatsapp_number: e.target.value })}
                placeholder="+91XXXXXXXXXX"
                data-testid="notif-number-input"
              />
              <div className="text-xs text-zinc-500 mt-1">
                Uses Meta WhatsApp Cloud API. Add API keys to the backend .env to enable real delivery.
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-100 pt-4">
              <div>
                <div className="font-medium text-zinc-950">Enable daily summary</div>
                <div className="text-xs text-zinc-500">Sends today's collections, expenses and net balance every day.</div>
              </div>
              <Switch
                checked={!!prefs.daily_summary_enabled}
                onCheckedChange={(v) => setPrefs({ ...prefs, daily_summary_enabled: v })}
                data-testid="notif-toggle"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-zinc-100 pt-4">
              <div>
                <Label>Delivery time (IST)</Label>
                <div className="relative">
                  <Input
                    type="time"
                    value={prefs.daily_summary_time || "20:00"}
                    onChange={(e) => setPrefs({ ...prefs, daily_summary_time: e.target.value })}
                    data-testid="notif-time-input"
                    className="pl-9"
                  />
                  <Clock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <div className="text-xs text-zinc-500 mt-1">
                  We send a summary once per day at this time (Asia/Kolkata).
                </div>
              </div>
              <div className="flex items-end">
                <Button
                  variant="outline"
                  onClick={testNow}
                  disabled={testing}
                  className="w-full"
                  data-testid="notif-test-btn"
                >
                  {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : "Send test now"}
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-[#F4F4F5] border border-zinc-200 rounded-md p-4 text-xs text-zinc-600 leading-relaxed">
          <strong className="text-zinc-950">How it works.</strong> A background scheduler ticks every 30 seconds and picks
          up every user whose daily-summary time matches the current IST minute. Your today's collections, expenses and net
          balance are formatted and sent to your WhatsApp number using the company's Meta Cloud API app. Until Meta keys are
          configured in <span className="font-mono-num">.env</span>, the message is logged as a preview only.
        </div>
      </div>
    </div>
  );
}
