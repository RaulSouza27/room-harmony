import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ReservaActions";
import { EmptyState, ErrorState, LoadingState } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useSaveUsuario,
  useUsuarios,
  useProfessions,
  useResetPassword,
  useInactivateUsuario,
} from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import type { Role, User } from "@/types";
import { DEFAULT_PASSWORD } from "@/config/api";
import {
  Search,
  ArrowUpDown,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { BulkUserImportDialog } from "@/components/BulkUserImportDialog";

export const Route = createFileRoute("/app/profissionais")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Profissionais — Clínica Escuta" },
      {
        name: "description",
        content: "Cadastro de psicólogos e administradores e status.",
      },
      { property: "og:title", content: "Profissionais — Clínica Escuta" },
      { property: "og:description", content: "Crie, edite e ative/inative profissionais." },
    ],
  }),
  component: ProfissionaisPage,
});

function ProfissionaisPage() {
  const { isAdmin } = useAuth();
  const usuariosQ = useUsuarios();
  const profissoesQ = useProfessions();
  const resetarSenha = useResetPassword();
  const inativarUsuario = useInactivateUsuario();

  // Estados de Filtro, Ordenação e Paginação
  const [searchQuery, setSearchQuery] = useState("");
  const [sortAlphabetical, setSortAlphabetical] = useState(false);
  const [hideInactive, setHideInactive] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [editando, setEditando] = useState<User | null>(null);
  const [open, setOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [alvoStatus, setAlvoStatus] = useState<User | null>(null);
  const [alvoReset, setAlvoReset] = useState<User | null>(null);

  const usuarios = usuariosQ.data ?? [];
  const profissoes = profissoesQ.data ?? [];

  // Filtragem de Busca e Inativos
  const filteredUsuarios = useMemo(() => {
    return usuarios.filter((u) => {
      if (hideInactive && u.status === "inativo") {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const cleanQueryDigits = query.replace(/\D/g, "");

        const matchesNome = (u.nome || "").toLowerCase().includes(query);
        const matchesEmail = (u.email || "").toLowerCase().includes(query);

        // Busca por CPF: só filtra por números limpos se a busca contiver dígitos
        const cleanCpf = (u.cpf || "").replace(/\D/g, "");
        const matchesCpf =
          cleanQueryDigits.length > 0
            ? cleanCpf.includes(cleanQueryDigits) || (u.cpf || "").toLowerCase().includes(query)
            : (u.cpf || "").toLowerCase().includes(query);

        // Busca por Telefone
        const cleanPhone = (u.telefone || "").replace(/\D/g, "");
        const matchesPhone =
          cleanQueryDigits.length > 0
            ? cleanPhone.includes(cleanQueryDigits) || (u.telefone || "").toLowerCase().includes(query)
            : (u.telefone || "").toLowerCase().includes(query);

        const matchesBoard = (u.boardNumber || "").toLowerCase().includes(query);
        const matchesEspecialidade = (u.especialidade || "").toLowerCase().includes(query);

        // Busca por Nome da Profissão (ex: Psicologia, Nutrição)
        const professionObj = profissoes.find((p) => Number(p.id) === Number(u.professionId));
        const matchesProfissao = professionObj
          ? professionObj.profission.toLowerCase().includes(query)
          : false;

        // Busca por Papel (Administrador / Locador)
        const papelStr = u.papel === "ADMINISTRADOR" ? "administrador" : "locador";
        const matchesPapel = papelStr.includes(query);

        return (
          matchesNome ||
          matchesEmail ||
          matchesCpf ||
          matchesPhone ||
          matchesBoard ||
          matchesEspecialidade ||
          matchesProfissao ||
          matchesPapel
        );
      }
      return true;
    });
  }, [usuarios, hideInactive, searchQuery, profissoes]);

  // Ordenação Alfabética A-Z
  const sortedUsuarios = useMemo(() => {
    const list = [...filteredUsuarios];
    if (sortAlphabetical) {
      list.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));
    }
    return list;
  }, [filteredUsuarios, sortAlphabetical]);

  // Paginação
  const totalItems = sortedUsuarios.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(currentPage, 1), totalPages);

  const paginatedUsuarios = useMemo(() => {
    const startIndex = (safePage - 1) * pageSize;
    return sortedUsuarios.slice(startIndex, startIndex + pageSize);
  }, [sortedUsuarios, safePage, pageSize]);

  return (
    <AppShell
      title="Profissionais"
      description={`${totalItems} profissional(is) encontrado(s)`}
      actions={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setBulkImportOpen(true)}
          >
            Cadastro em massa
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditando(null);
              setOpen(true);
            }}
          >
            Novo profissional
          </Button>
        </div>
      }
    >
      {/* Barra de Filtros, Pesquisa e Controles */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome, e-mail, CPF, telefone ou conselho..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="pl-9 pr-4 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={sortAlphabetical ? "default" : "outline"}
            onClick={() => setSortAlphabetical((v) => !v)}
            className="gap-1.5"
            title="Ordenar profissionais em ordem alfabética"
          >
            <ArrowUpDown className="size-3.5" />
            <span>{sortAlphabetical ? "Ordem: A-Z" : "Ordem: Padrão"}</span>
          </Button>

          <Button
            size="sm"
            variant={hideInactive ? "default" : "outline"}
            onClick={() => {
              setHideInactive((v) => !v);
              setCurrentPage(1);
            }}
            className="gap-1.5"
            title="Ocultar ou exibir profissionais inativos"
          >
            {hideInactive ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            <span>{hideInactive ? "Ocultando Inativos" : "Exibindo Todos"}</span>
          </Button>
        </div>
      </div>

      {usuariosQ.isLoading ? (
        <LoadingState />
      ) : usuariosQ.error ? (
        <ErrorState message={usuariosQ.error.message} />
      ) : sortedUsuarios.length === 0 ? (
        <EmptyState title="Nenhum profissional encontrado com os filtros selecionados." />
      ) : (
        <>
          <ul className="space-y-3">
            {paginatedUsuarios.map((u) => (
              <li key={u.id} className="rounded-xl border border-border bg-card p-4 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-card-foreground">{u.nome}</p>
                      <Badge variant="secondary">
                        {u.papel === "ADMINISTRADOR" ? "Administrador" : "Locador(a)"}
                      </Badge>
                      {u.professionId ? (
                        <Badge variant="outline" className="border-primary/30 text-primary">
                          {profissoes.find((p) => Number(p.id) === Number(u.professionId))?.profission ?? "Profissão"}
                        </Badge>
                      ) : null}
                      <Badge
                        variant="outline"
                        className={
                          u.status === "ativo"
                            ? "border-success/40 bg-success/15 text-success-foreground"
                            : "text-muted-foreground bg-muted/30"
                        }
                      >
                        {u.status === "ativo" ? "Ativo" : "Inativo"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{u.email}</p>
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1 text-xs text-muted-foreground bg-muted/20 p-2.5 rounded-lg border border-border/40">
                      {u.telefone && <div><strong>Telefone:</strong> {u.telefone}</div>}
                      {u.cpf && <div><strong>CPF:</strong> {u.cpf}</div>}
                      {u.boardNumber && <div><strong>Reg. Conselho:</strong> {u.boardNumber}</div>}
                      {u.cep && <div><strong>CEP:</strong> {u.cep}</div>}
                      {u.endereco && <div className="sm:col-span-2 truncate"><strong>Endereço:</strong> {u.endereco}</div>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditando(u);
                        setOpen(true);
                      }}
                    >
                      Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive border-destructive/20 hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setAlvoReset(u)}
                    >
                      Resetar Senha
                    </Button>
                    {isAdmin && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className={
                          u.status === "ativo"
                            ? "text-destructive hover:bg-destructive/10 hover:text-destructive font-medium"
                            : "text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-medium"
                        }
                        onClick={() => setAlvoStatus(u)}
                      >
                        {u.status === "ativo" ? "Inativar" : "Ativar"}
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {/* Paginação */}
          {totalPages > 1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
              <div>
                Exibindo <strong>{(safePage - 1) * pageSize + 1}</strong> a{" "}
                <strong>{Math.min(safePage * pageSize, totalItems)}</strong> de{" "}
                <strong>{totalItems}</strong> profissional(is)
              </div>

              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  className="h-8 px-2.5"
                >
                  <ChevronLeft className="size-4 mr-1" /> Anterior
                </Button>

                <span className="px-2 font-medium text-foreground">
                  Página {safePage} de {totalPages}
                </span>

                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  className="h-8 px-2.5"
                >
                  Próxima <ChevronRight className="size-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ProfissionalDialog open={open} onOpenChange={setOpen} usuario={editando} />

      <BulkUserImportDialog open={bulkImportOpen} onOpenChange={setBulkImportOpen} />

      <ConfirmDialog
        open={!!alvoStatus}
        onOpenChange={(v) => !v && setAlvoStatus(null)}
        title={alvoStatus?.status === "ativo" ? "Inativar profissional?" : "Ativar profissional?"}
        description={
          alvoStatus?.status === "ativo"
            ? `TEM CERTEZA que deseja inativar o profissional "${alvoStatus?.nome}"? Ele perderá o acesso à plataforma e a ação será registrada no histórico de auditoria.`
            : `Deseja reativar o acesso do profissional "${alvoStatus?.nome}" à plataforma? A ação será registrada no histórico de auditoria.`
        }
        confirmLabel={alvoStatus?.status === "ativo" ? "Sim, Inativar" : "Sim, Ativar"}
        destructive={alvoStatus?.status === "ativo"}
        onConfirm={() => {
          if (alvoStatus) {
            inativarUsuario.mutate({
              id: alvoStatus.id,
              status: alvoStatus.status === "ativo" ? "inativo" : "ativo",
              usuario: alvoStatus,
            });
            setAlvoStatus(null);
          }
        }}
      />

      <ConfirmDialog
        open={!!alvoReset}
        onOpenChange={(v) => !v && setAlvoReset(null)}
        title="Resetar senha?"
        description={
          alvoReset
            ? `TEM CERTEZA que quer resetar a senha desse profissional (${alvoReset.nome})?`
            : ""
        }
        confirmLabel="Resetar"
        destructive
        onConfirm={() => {
          if (alvoReset) {
            resetarSenha.mutate(alvoReset.id);
            setAlvoReset(null);
          }
        }}
      />
    </AppShell>
  );
}

function ProfissionalDialog({
  open,
  onOpenChange,
  usuario,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  usuario: User | null;
}) {
  const salvar = useSaveUsuario();
  const profissoesQ = useProfessions();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [papel, setPapel] = useState<Role>("LOCADOR");
  const [status, setStatus] = useState<"ativo" | "inativo">("ativo");
  const [professionId, setProfessionId] = useState<string>("0");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [endereco, setEndereco] = useState("");
  const [cep, setCep] = useState("");
  const [boardNumber, setBoardNumber] = useState("");
  const [photo, setPhoto] = useState("");

  useEffect(() => {
    if (!open) return;
    setNome(usuario?.nome ?? "");
    setEmail(usuario?.email ?? "");
    setPapel(usuario?.papel ?? "LOCADOR");
    setStatus(usuario?.status ?? "ativo");
    setProfessionId(usuario?.professionId ? String(usuario.professionId) : "0");
    setPhone(usuario?.telefone ?? "");
    setCpf(usuario?.cpf ?? "");
    setEndereco(usuario?.endereco ?? "");
    setCep(usuario?.cep ?? "");
    setBoardNumber(usuario?.boardNumber ?? "");
    setPhoto(usuario?.foto ?? "");
  }, [open, usuario]);

  const cleanCpf = cpf.replace(/\D/g, "");
  const cleanCep = cep.replace(/\D/g, "");

  const valido =
    nome.trim().length > 2 &&
    /\S+@\S+\.\S+/.test(email) &&
    (cleanCpf.length === 0 || cleanCpf.length === 11) &&
    (cleanCep.length === 0 || cleanCep.length === 8) &&
    (papel !== "LOCADOR" || professionId !== "0");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{usuario ? "Editar profissional" : "Novo profissional"}</DialogTitle>
          <DialogDescription>
            {usuario ? "Atualize os dados do usuário." : `A senha inicial padrão é ${DEFAULT_PASSWORD}.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-col items-center justify-center gap-2 mb-2">
            <Label className="text-xs font-semibold text-muted-foreground">Foto de Perfil</Label>
            <div className="relative group size-20 rounded-full border border-border overflow-hidden bg-muted flex items-center justify-center shadow-soft">
              {photo ? (
                <>
                  <img src={photo} alt="Foto de perfil" className="size-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhoto("")}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold cursor-pointer"
                  >
                    Remover
                  </button>
                </>
              ) : (
                <label className="cursor-pointer size-full flex flex-col items-center justify-center text-[10px] text-muted-foreground hover:text-foreground">
                  <span>Adicionar</span>
                  <span>Foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        try {
                          const base64 = await fileToBase64(file);
                          setPhoto(base64);
                        } catch (err) {
                          console.error(err);
                        }
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="nome">Nome completo</Label>
            <Input
              id="nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              maxLength={100}
            />
          </div>
          
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={255}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Telefone</Label>
              <Input
                id="phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={20}
                placeholder="(00) 00000-0000"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="cpf">CPF</Label>
              <Input
                id="cpf"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                maxLength={14}
                placeholder="000.000.000-00"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="boardNumber">Registro do Conselho (CRP/etc)</Label>
              <Input
                id="boardNumber"
                value={boardNumber}
                onChange={(e) => setBoardNumber(e.target.value)}
                maxLength={11}
                placeholder="Ex: CRP-00000"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="cep">CEP</Label>
              <Input
                id="cep"
                value={cep}
                onChange={(e) => setCep(e.target.value)}
                maxLength={9}
                placeholder="00000-000"
              />
            </div>
            <div className="col-span-2 space-y-2">
              <Label htmlFor="endereco">Endereço</Label>
              <Input
                id="endereco"
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
                maxLength={150}
                placeholder="Rua, número, complemento"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Papel</Label>
            <Select value={papel} onValueChange={(v) => setPapel(v as Role)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="LOCADOR">Locador(a)</SelectItem>
                <SelectItem value="ADMINISTRADOR">Administrador</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {papel === "LOCADOR" && (
            <div className="space-y-2">
              <Label>Profissão</Label>
              <Select value={professionId} onValueChange={setProfessionId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione uma profissão" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Selecione uma profissão</SelectItem>
                  {(profissoesQ.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.profission}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as "ativo" | "inativo")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ativo">Ativo</SelectItem>
                <SelectItem value="inativo">Inativo</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!valido || salvar.isPending}
            onClick={async () => {
              await salvar.mutateAsync({
                ...(usuario ? { id: usuario.id } : {}),
                nome: nome.trim(),
                email: email.trim(),
                papel,
                status,
                professionId: papel === "LOCADOR" && professionId !== "0" ? Number(professionId) : null,
                telefone: phone.trim(),
                cpf: cleanCpf,
                endereco: endereco.trim(),
                cep: cleanCep,
                boardNumber: boardNumber.trim(),
                foto: photo,
              });
              onOpenChange(false);
            }}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}
