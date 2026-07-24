import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useNavigate, Navigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Eye, EyeOff, Loader2, TrendingUp } from "lucide-react";

export default function Login() {
  const { user, login, error, setError } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("admin@crm.com");
  const [password, setPassword] = useState("Admin@123");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);

  if (user && user !== null) return <Navigate to="/dashboard" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await login(email, password);
      navigate("/dashboard");
    } catch {
      /* error already set */
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left visual */}
      <div className="hidden lg:flex relative flex-col justify-between bg-zinc-950 text-white p-12 overflow-hidden">
        <div className="absolute inset-0 opacity-40">
          <img
            src="https://images.pexels.com/photos/36123565/pexels-photo-36123565.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940"
            alt=""
            className="w-full h-full object-cover"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-br from-zinc-950/95 via-zinc-950/70 to-[#002FA7]/50" />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-[#002FA7] grid place-items-center font-heading font-bold text-lg">
              F
            </div>
            <span className="font-heading font-semibold text-xl">FinCRM</span>
          </div>
        </div>
        <div className="relative z-10 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-white/70">
            <TrendingUp className="w-4 h-4" /> Finance & Expense Suite
          </div>
          <h2 className="font-heading text-4xl xl:text-5xl font-semibold leading-tight">
            Track every rupee.
            <br />
            <span className="text-white/60">In and out.</span>
          </h2>
          <p className="text-white/60 max-w-md leading-relaxed">
            Role-based CRM for daily cash collections, expense tracking, printable A4 sheets and audit-ready reports.
          </p>
        </div>
      </div>

      {/* Right form */}
      <div className="flex flex-col justify-center p-8 md:p-16 bg-white">
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-8 flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-[#002FA7] grid place-items-center text-white font-heading font-bold">F</div>
            <span className="font-heading font-semibold text-lg text-zinc-950">FinCRM</span>
          </div>

          <h1 className="font-heading text-3xl font-semibold text-zinc-950 tracking-tight">Welcome back</h1>
          <p className="text-zinc-500 mt-2 mb-8">Sign in to access your dashboard.</p>

          <form onSubmit={submit} className="space-y-5" data-testid="login-form">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                data-testid="login-email-input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                required
                className="focus-visible:ring-[#002FA7] focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input
                  id="password"
                  data-testid="login-password-input"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="pr-10 focus-visible:ring-[#002FA7] focus-visible:ring-2"
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 transition-colors"
                  aria-label="Toggle password visibility"
                  data-testid="toggle-password-btn"
                >
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                data-testid="login-error"
                className="text-sm text-[#DC2626] bg-[#EF4444]/10 border border-[#EF4444]/20 rounded-md px-3 py-2"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={loading}
              data-testid="login-submit-btn"
              className="w-full bg-[#002FA7] hover:bg-[#002FA7]/90 text-white h-11"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Sign in"}
            </Button>
          </form>

          <div className="mt-8 pt-6 border-t border-zinc-200">
            <div className="text-xs text-zinc-500 mb-2 uppercase tracking-wider">Demo credentials</div>
            <div className="font-mono-num text-sm text-zinc-700">
              admin@crm.com &nbsp;·&nbsp; Admin@123
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
