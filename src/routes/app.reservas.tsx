import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRightLeft, Coins, Eye, FileText, Images, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  AprovacaoActions,
  CancelarReservaButton,
  ExcluirReservaButton,
  ConfirmDialog,
} from "@/components/ReservaActions";
import { ReservaFormDialog } from "@/components/ReservaFormDialog";
import { ReservaEspecialDialog } from "@/components/ReservaEspecialDialog";
import { ReservaDetailDialog } from "@/components/ReservaDetailDialog";
import { TransferirHorarioDialog } from "@/components/TransferirHorarioDialog";
import { useAuth } from "@/contexts/AuthContext";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ReceiptViewerDialog } from "@/components/ReceiptViewerDialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useReservas,
  useSalas,
  useUnidades,
  useUsuarios,
  useDeleteReservasBatch,
  useCancelReservasBatch,
} from "@/hooks/useApi";
import { Badge } from "@/components/ui/badge";
import { formatarData, isReservaEspecial } from "@/lib/format";
import type { Reserva } from "@/types";

function getInitials(name?: string) {
  if (!name) return "U";
  const parts = name.trim().split(" ");
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (parts.length >= 2 && first && last && first[0] && last[0]) {
    return `${first[0]}${last[0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export const Route = createFileRoute("/app/reservas")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Todas as reservas — Clínica Escuta" },
      {
        name: "description",
        content: "Gestão completa das reservas: filtros por unidade, sala, profissional e período.",
      },
      { property: "og:title", content: "Todas as reservas — Clínica Escuta" },
      {
        property: "og:description",
        content: "Edite, cancele ou exclua reservas de qualquer profissional.",
      },
    ],
  }),
  component: ReservasPage,
});

function ReservasPage() {
  const [unidade, setUnidade] = useState("todas");
  const [sala, setSala] = useState("todas");
  const [profissional, setProfissional] = useState("todos");
  const [status, setStatus] = useState("todos");
  const [tipoFiltro, setTipoFiltro] = useState("todos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");

  const filters = useMemo(() => {
    return {
      startDate: de || undefined,
      endDate: ate || undefined,
      userId: profissional !== "todos" ? profissional : undefined,
      roomId: sala !== "todas" ? sala : undefined,
      unitId: unidade !== "todas" ? unidade : undefined,
      status: status !== "todos" ? status : undefined,
    };
  }, [de, ate, profissional, sala, unidade, status]);

  const reservasQ = useReservas(filters);
  const salasQ = useSalas();
  const unidadesQ = useUnidades();
  const usuariosQ = useUsuarios();
  const { isAdmin } = useAuth();
  const [criar, setCriar] = useState(false);
  const [criarEspecial, setCriarEspecial] = useState(false);
  const [editando, setEditando] = useState<Reserva | null>(null);
  const [transferindoReserva, setTransferindoReserva] = useState<Reserva | null>(null);
  const [detalheReserva, setDetalheReserva] = useState<Reserva | null>(null);
  const [alvoVisualizacaoComprovante, setAlvoVisualizacaoComprovante] = useState<string | null>(
    null,
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [confirmBatchCancel, setConfirmBatchCancel] = useState(false);
  const excluirLote = useDeleteReservasBatch();
  const cancelarLote = useCancelReservasBatch();

  const reservas = reservasQ.data ?? [];
  const salas = salasQ.data ?? [];
  const unidades = unidadesQ.data ?? [];
  const usuarios = usuariosQ.data ?? [];

  const lista = reservas
    .filter((r) => unidade === "todas" || r.unidade_id === unidade)
    .filter((r) => sala === "todas" || r.sala_id === sala)
    .filter((r) => profissional === "todos" || r.profissional_id === profissional)
    .filter((r) => status === "todos" || r.status === status)
    .filter((r) => {
      if (tipoFiltro === "todos") return true;
      if (tipoFiltro === "especial") return isReservaEspecial(r);
      if (isReservaEspecial(r)) return false;
      if (tipoFiltro === "turno") return r.recorrencia === "semanal_anual" || (r.recorrencia as string) === "turno";
      if (tipoFiltro === "fixa") return r.recorrencia === "semanal_mensal" || (r.recorrencia as string) === "semanal";
      if (tipoFiltro === "avulsa") return r.recorrencia === "unica";
      return true;
    })
    .filter((r) => !de || r.data >= de)
    .filter((r) => !ate || r.data <= ate)
    .sort((a, b) => (b.data + b.hora_inicio).localeCompare(a.data + a.hora_inicio));

  const selectedCancelableIds = useMemo(
    () =>
      selectedIds.filter((id) => {
        const res = reservas.find((r) => r.id === id);
        return res && res.status !== "cancelada";
      }),
    [selectedIds, reservas],
  );

  const handleBatchDelete = async () => {
    await excluirLote.mutateAsync(selectedIds);
    setSelectedIds([]);
    setConfirmBatchDelete(false);
  };

  const handleBatchCancel = async () => {
    await cancelarLote.mutateAsync(selectedCancelableIds);
    setSelectedIds([]);
    setConfirmBatchCancel(false);
  };

  const listaComComprovante = useMemo(
    () =>
      lista.filter(
        (r) =>
          r.comprovante &&
          r.comprovante !== "empty" &&
          r.comprovante !== "reserva_especial_admin" &&
          r.comprovante !== "credito_pacote",
      ),
    [lista],
  );

  return (
    <AppShell
      title="Todas as reservas"
      description={`${lista.length} registro(s)`}
      actions={
        <div className="flex flex-wrap gap-2">
          {isAdmin && selectedCancelableIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
              onClick={() => setConfirmBatchCancel(true)}
              disabled={cancelarLote.isPending || excluirLote.isPending}
            >
              Cancelar {selectedCancelableIds.length} selecionada(s)
            </Button>
          )}
          {selectedIds.length > 0 && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setConfirmBatchDelete(true)}
              disabled={excluirLote.isPending || cancelarLote.isPending}
            >
              Excluir {selectedIds.length} selecionada(s)
            </Button>
          )}
          {listaComComprovante.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-foreground border-border hover:bg-muted/30"
              onClick={() => setAlvoVisualizacaoComprovante(listaComComprovante[0]!.id)}
            >
              <Images className="size-4 text-primary" />
              Comprovantes ({listaComComprovante.length})
            </Button>
          )}
          {isAdmin && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
              onClick={() => setCriarEspecial(true)}
            >
              <Sparkles className="size-4 text-amber-500" />
              Reserva Especial (Admin)
            </Button>
          )}
          <Button size="sm" onClick={() => setCriar(true)}>
            Nova reserva
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 rounded-xl border border-border bg-card p-4 shadow-soft md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div className="space-y-2">
            <Label>Unidade</Label>
            <Select
              value={unidade}
              onValueChange={(v) => {
                setUnidade(v);
                setSala("todas");
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                {unidades.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Sala</Label>
            <Select value={sala} onValueChange={setSala}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                {salas
                  .filter((s) => unidade === "todas" || s.unidade_id === unidade)
                  .map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nome}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Profissional</Label>
            <Select value={profissional} onValueChange={setProfissional}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {usuarios
                  .filter((u) => u.status === "ativo")
                  .map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.nome}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="pendente">Pendente</SelectItem>
                <SelectItem value="aprovada">Aprovada</SelectItem>
                <SelectItem value="solicitacao_cancelamento">Solicitação de Cancelamento</SelectItem>
                <SelectItem value="reagendar">A Reagendar (Feriado)</SelectItem>
                <SelectItem value="negada">Negada</SelectItem>
                <SelectItem value="cancelada">Cancelada</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Tipo</Label>
            <Select value={tipoFiltro} onValueChange={setTipoFiltro}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os tipos</SelectItem>
                <SelectItem value="avulsa">Hora avulsa</SelectItem>
                <SelectItem value="fixa">Hora fixa</SelectItem>
                <SelectItem value="turno">Turno</SelectItem>
                <SelectItem value="especial">Reserva Especial</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="de">De</Label>
            <Input id="de" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ate">Até</Label>
            <Input id="ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
          </div>
        </div>

        {reservasQ.isLoading ? (
          <LoadingState />
        ) : reservasQ.error ? (
          <ErrorState message={reservasQ.error.message} />
        ) : lista.length === 0 ? (
          <EmptyState title="Nenhuma reserva encontrada" description="Ajuste os filtros acima." />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 px-4 py-3 bg-muted/30 border border-border rounded-xl text-sm justify-between shadow-soft">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="select-all"
                  checked={selectedIds.length === lista.length && lista.length > 0}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      setSelectedIds(lista.map((r) => r.id));
                    } else {
                      setSelectedIds([]);
                    }
                  }}
                />
                <Label htmlFor="select-all" className="cursor-pointer font-medium text-foreground select-none">
                  Selecionar todas as {lista.length} reservas filtradas
                </Label>
              </div>
              {selectedIds.length > 0 && (
                <div className="flex items-center gap-3">
                  {selectedCancelableIds.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                      onClick={() => setConfirmBatchCancel(true)}
                      disabled={cancelarLote.isPending || excluirLote.isPending}
                    >
                      Cancelar {selectedCancelableIds.length} selecionada(s)
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-xs text-primary hover:underline font-semibold"
                  >
                    Limpar seleção
                  </button>
                </div>
              )}
            </div>

            <ul className="space-y-3">
              {lista.map((r) => {
                const isSelected = selectedIds.includes(r.id);
                const prof = usuarios.find((u) => u.id === r.profissional_id);
                return (
                  <li
                    key={r.id}
                    className={`rounded-xl border p-4 shadow-soft transition-colors flex gap-4 items-start ${
                      isSelected
                        ? "border-primary/45 bg-primary/5"
                        : "border-border bg-card"
                    }`}
                  >
                    <Checkbox
                      className="mt-1"
                      checked={isSelected}
                      onCheckedChange={(checked) => {
                        setSelectedIds((prev) =>
                          checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                        );
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-3">
                            <Avatar className="size-10 border border-border shrink-0 mt-0.5">
                              <AvatarImage src={prof?.foto} alt={prof?.nome ?? "Profissional"} />
                              <AvatarFallback className="bg-primary/10 text-primary font-semibold text-xs">
                                {getInitials(prof?.nome)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-card-foreground">
                                  {prof?.nome ?? "—"}
                                </p>
                                <StatusBadge status={r.status} />
                                {r.paid_with_credits && (
                                  <Badge
                                    variant="outline"
                                    className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1 text-[11px]"
                                  >
                                    <Coins className="size-3" />
                                    Crédito ({r.credit_hours_used || 1}h)
                                  </Badge>
                                )}
                                {isReservaEspecial(r) && (
                                  <Badge className="bg-[#78350f]/20 border border-[#78350f]/40 text-[#451a03] dark:text-[#fde68a] text-[11px] font-medium gap-1 hover:bg-[#78350f]/30">
                                    <Sparkles className="size-3 text-amber-500" />
                                    Reserva Especial
                                  </Badge>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground mt-0.5">
                                <span>{prof?.especialidade ?? "Psicólogo(a)"}</span>
                                {prof?.boardNumber ? (
                                  <>
                                    <span>•</span>
                                    <span>CRP: {prof.boardNumber}</span>
                                  </>
                                ) : null}
                                {prof?.telefone ? (
                                  <>
                                    <span>•</span>
                                    <span>Tel: {prof.telefone}</span>
                                  </>
                                ) : null}
                              </div>

                              <p className="mt-2 text-sm text-card-foreground">
                                {salas.find((s) => s.id === r.sala_id)?.nome ?? "—"} ·{" "}
                                {unidades.find((u) => u.id === r.unidade_id)?.nome ?? "—"} ·{" "}
                                {formatarData(r.data)} · {r.hora_inicio}–{r.hora_fim}
                              </p>

                              {r.motivo_negacao ? (
                                <p className="mt-1 text-xs text-destructive">Negada: {r.motivo_negacao}</p>
                              ) : null}
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setDetalheReserva(r)}
                                  className="inline-flex items-center gap-1.5 text-xs text-primary font-medium hover:underline bg-primary/5 hover:bg-primary/10 border border-primary/20 px-2.5 py-1 rounded-md transition-colors"
                                >
                                  <Eye className="size-3.5" />
                                  Detalhes
                                </button>

                                {r.comprovante &&
                                r.comprovante !== "empty" &&
                                r.comprovante !== "credito_pacote" ? (
                                  <button
                                    type="button"
                                    onClick={() => setAlvoVisualizacaoComprovante(r.id)}
                                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-medium hover:underline bg-muted/30 border border-border px-2.5 py-1 rounded-md transition-colors"
                                  >
                                    <FileText className="size-3.5" />
                                    Ver comprovante
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {r.status === "pendente" ? (
                            <AprovacaoActions reserva={r} reservas={reservas} compact />
                          ) : null}
                          {isAdmin && r.status !== "cancelada" && r.status !== "negada" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                              onClick={() => setTransferindoReserva(r)}
                            >
                              <ArrowRightLeft className="size-3.5" />
                              Transferir Horário
                            </Button>
                          ) : null}
                          <Button size="sm" variant="outline" onClick={() => setEditando(r)}>
                            Editar
                          </Button>
                          {r.status !== "cancelada" ? <CancelarReservaButton reserva={r} /> : null}
                          <ExcluirReservaButton reserva={r} />
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <ReservaFormDialog
        open={criar}
        onOpenChange={setCriar}
        unidades={unidades}
        salas={salas}
        usuarios={usuarios}
        reservas={reservas}
      />
      <ReservaEspecialDialog
        open={criarEspecial}
        onOpenChange={setCriarEspecial}
        unidades={unidades}
        salas={salas}
        usuarios={usuarios}
      />
      {editando ? (
        <ReservaFormDialog
          open={!!editando}
          onOpenChange={(v) => !v && setEditando(null)}
          unidades={unidades}
          salas={salas}
          usuarios={usuarios}
          reservas={reservas}
          reserva={editando}
        />
      ) : null}

      <ReceiptViewerDialog
        open={!!alvoVisualizacaoComprovante}
        onOpenChange={(v) => !v && setAlvoVisualizacaoComprovante(null)}
        reservaId={alvoVisualizacaoComprovante}
        reservas={lista}
        salas={salas}
        unidades={unidades}
        usuarios={usuarios}
        onNavigateReservaId={(id) => setAlvoVisualizacaoComprovante(id)}
      />

      <ReservaDetailDialog
        open={!!detalheReserva}
        onOpenChange={(v) => !v && setDetalheReserva(null)}
        reserva={detalheReserva}
        sala={salas.find((s) => s.id === detalheReserva?.sala_id)}
        unidade={unidades.find((u) => u.id === detalheReserva?.unidade_id)}
        usuario={usuarios.find((u) => u.id === detalheReserva?.profissional_id)}
      />
      <TransferirHorarioDialog
        open={!!transferindoReserva}
        onOpenChange={(v) => !v && setTransferindoReserva(null)}
        reserva={transferindoReserva}
        sala={salas.find((s) => s.id === transferindoReserva?.sala_id)}
        unidade={unidades.find((u) => u.id === transferindoReserva?.unidade_id)}
        usuarios={usuarios}
      />
      <ConfirmDialog
        open={confirmBatchCancel}
        onOpenChange={setConfirmBatchCancel}
        title={`Cancelar ${selectedCancelableIds.length} reserva(s) selecionada(s)?`}
        description="As reservas selecionadas terão seu status alterado para cancelada e os horários correspondentes serão liberados na agenda."
        confirmLabel="Confirmar cancelamento"
        destructive
        onConfirm={handleBatchCancel}
      />
      <ConfirmDialog
        open={confirmBatchDelete}
        onOpenChange={setConfirmBatchDelete}
        title={`Excluir ${selectedIds.length} reserva(s) definitivamente?`}
        description="Esta ação removerá todas as reservas selecionadas e não poderá ser desfeita."
        confirmLabel="Excluir"
        destructive
        onConfirm={handleBatchDelete}
      />
    </AppShell>
  );
}
