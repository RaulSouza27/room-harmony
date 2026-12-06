import { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, ShieldCheck, UserRound } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useChangelog } from "@/hooks/useApi";
import { ErrorState, LoadingState } from "@/components/common";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ChangelogDialog({ open, onOpenChange }: Props) {
  const { user, isAdmin } = useAuth();
  const [audienceTab, setAudienceTab] = useState<"ADMIN" | "LOCADOR">(
    isAdmin ? "ADMIN" : "LOCADOR",
  );

  useEffect(() => {
    setAudienceTab(isAdmin ? "ADMIN" : "LOCADOR");
  }, [isAdmin, open]);

  const effectiveAudience = isAdmin ? audienceTab : "LOCADOR";
  const changelogQ = useChangelog(effectiveAudience, open && !!user?.id);
  const releases = changelogQ.data ?? [];

  useEffect(() => {
    if (open && user?.id && releases.length > 0 && releases[0]?.version) {
      const storageKey = `clinica-salas-changelog-seen-${user.id}-${isAdmin ? "ADMIN" : "LOCADOR"}`;
      localStorage.setItem(storageKey, releases[0].version);
    }
  }, [open, user?.id, isAdmin, releases]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-4">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="size-5 text-primary" />
              Novidades da Plataforma (Changelog)
            </DialogTitle>
            <Badge
              variant="outline"
              className={cn(
                "text-[11px] gap-1 font-semibold",
                effectiveAudience === "ADMIN"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  : "border-primary/40 bg-primary/10 text-primary",
              )}
            >
              {effectiveAudience === "ADMIN" ? (
                <>
                  <ShieldCheck className="size-3.5" />
                  Admins
                </>
              ) : (
                <>
                  <UserRound className="size-3.5" />
                  Locatários
                </>
              )}
            </Badge>
          </div>
          <DialogDescription>
            {isAdmin
              ? "Notas da versão carregadas diretamente do arquivo CHANGELOG.md para o perfil Administrador."
              : "Confira as novas funcionalidades e melhorias liberadas na plataforma da Clínica Escuta."}
          </DialogDescription>
        </DialogHeader>

        {isAdmin && (
          <div className="pt-1">
            <Tabs
              value={audienceTab}
              onValueChange={(v) => setAudienceTab(v as "ADMIN" | "LOCADOR")}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="ADMIN" className="gap-1.5 text-xs">
                  <ShieldCheck className="size-3.5" />
                  Admins
                </TabsTrigger>
                <TabsTrigger value="LOCADOR" className="gap-1.5 text-xs">
                  <UserRound className="size-3.5" />
                  Locatários
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        )}

        <div className="space-y-5 py-2">
          {changelogQ.isLoading ? (
            <LoadingState label="Carregando informações do CHANGELOG.md..." />
          ) : changelogQ.error ? (
            <ErrorState message={(changelogQ.error as Error).message} />
          ) : releases.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhuma nota de atualização disponível no CHANGELOG.md.
            </p>
          ) : (
            releases.map((rel, idx) => (
              <div
                key={`${rel.version}-${rel.audience}`}
                className={cn(
                  "rounded-xl border p-4 space-y-3.5",
                  idx === 0
                    ? "border-primary/35 bg-primary/5 shadow-soft"
                    : "border-border bg-card",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={idx === 0 ? "default" : "secondary"}
                      className="font-mono text-xs"
                    >
                      Versão: v{rel.version.replace(/^v/i, "")}
                    </Badge>
                  </div>
                  {rel.releaseDate ? (
                    <span className="text-xs text-muted-foreground font-medium">
                      {rel.releaseDate}
                    </span>
                  ) : null}
                </div>

                <ul className="space-y-2.5">
                  {rel.items.map((item, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 rounded-lg border border-border/60 bg-background/80 p-3 text-xs text-foreground leading-relaxed"
                    >
                      <CheckCircle2 className="size-4 shrink-0 text-primary mt-0.5" />
                      <span>{item.description || item.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end pt-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
