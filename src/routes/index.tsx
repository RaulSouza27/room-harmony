import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { getAppVersion } from "@/services/api";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Entrar — Clínica Escuta Gestão de Salas" },
      {
        name: "description",
        content:
          "Acesse o sistema de gestão de salas da Clínica Escuta para consultar disponibilidade e solicitar reservas.",
      },
      { property: "og:title", content: "Entrar — Clínica Escuta Gestão de Salas" },
      {
        property: "og:description",
        content: "Login para psicólogos e administradores da Clínica Escuta.",
      },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [showSenha, setShowSenha] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [appVersion, setAppVersion] = useState<string>("");

  useEffect(() => {
    getAppVersion().then((v) => {
      if (v) setAppVersion(v);
    });
  }, []);

  useEffect(() => {
    if (user) {
      if (user.firstLogin) {
        navigate({ to: "/app/reset-first-password", replace: true });
      } else {
        navigate({ to: "/app/dashboard", replace: true });
      }
    }
  }, [user, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const loggedUser = await signIn(email, senha);
      if (loggedUser.firstLogin) {
        navigate({ to: "/app/reset-first-password", replace: true });
      } else {
        navigate({ to: "/app/dashboard", replace: true });
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha no login.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-sidebar p-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex size-10 items-center justify-center rounded-xl overflow-hidden">
            <img src="/logo.PNG" alt="Logo" className="size-8 object-contain" />
          </div>
          <p className="text-sm font-semibold">Clínica Escuta</p>
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight text-foreground">
            Salas organizadas, atendimentos tranquilos.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Consulte a disponibilidade em tempo real, solicite reservas em qualquer unidade e
            acompanhe as aprovações da coordenação em um só lugar.
          </p>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Usuários são criados pelo administrador da clínica.</span>
          {appVersion ? (
            <span className="rounded-md border border-border bg-background/60 px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
              Versão: {appVersion.startsWith("v") ? appVersion : `v${appVersion}`}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex size-10 items-center justify-center rounded-xl overflow-hidden">
              <img src="/logo.PNG" alt="Logo" className="size-8 object-contain" />
            </div>
            <p className="text-sm font-semibold">Clínica Escuta</p>
          </div>

          <h1 className="text-2xl font-semibold text-foreground">Entrar</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Use as credenciais fornecidas pela administração.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@clinica.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="senha">Senha</Label>
              <div className="relative">
                <Input
                  id="senha"
                  type={showSenha ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="••••••••"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowSenha((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm p-0.5"
                  aria-label={showSenha ? "Ocultar senha" : "Exibir senha"}
                >
                  {showSenha ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            {erro ? (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {erro}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={enviando || loading}>
              {enviando ? <Loader2 className="size-4 animate-spin" /> : null}
              Entrar
            </Button>
          </form>

          {appVersion ? (
            <p className="mt-6 text-center font-mono text-xs text-muted-foreground">
              Versão: {appVersion.startsWith("v") ? appVersion : `v${appVersion}`}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
