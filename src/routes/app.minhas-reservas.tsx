import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/common";
import { CancelarReservaButton, ConfirmDialog } from "@/components/ReservaActions";
import { ReceiptViewerDialog } from "@/components/ReceiptViewerDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useCancelReservasBatch, useExpiringAlerts, useReservas, useSalas, useUnidades } from "@/hooks/useApi";
import { formatarData, formatRecorrencia, isReservaComMaisDe24h } from "@/lib/format";
import type { ExpiringReservationAlert, Reserva, ReservaStatus } from "@/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ExpiringReservationsAlert } from "@/components/ExpiringReservationsAlert";
import {
  AlertCircle,
  FileText,
  BellRing,
  Calendar as CalendarIcon,
  Coins,
  Pencil,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ReservaFormDialog } from "@/components/ReservaFormDialog";
import { getNotifications, markNotificationsAsRead, type UserNotification } from "@/services/notificationService";
import { toast } from "sonner";

export const Route = createFileRoute("/app/minhas-reservas")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Minhas reservas — Clínica Escuta" },
      {
        name: "description",
        content:
          "Histórico das suas reservas de sala com status, solicitação de cancelamento e motivo de negação.",
      },
      { property: "og:title", content: "Minhas reservas — Clínica Escuta" },
      {
        property: "og:description",
        content: "Acompanhe pendentes, aprovadas, solicitações de cancelamento e negadas.",
      },
    ],
  }),
  component: MinhasReservasPage,
});

const filtros: Array<{ value: "ativas" | ReservaStatus; label: string }> = [
  { value: "ativas", label: "Ativas" },
  { value: "reagendar", label: "A Reagendar (Feriado)" },
  { value: "pendente", label: "Pendentes" },
  { value: "aprovada", label: "Aprovadas" },
  { value: "solicitacao_cancelamento", label: "Solicitado Cancelamento" },
  { value: "negada", label: "Negadas" },
  { value: "cancelada", label: "Canceladas" },
];

function MinhasReservasPage() {
  const { user } = useAuth();
  const reservasQ = useReservas(user?.id ? { userId: user.id } : undefined);
  const salasQ = useSalas();
  const unidadesQ = useUnidades();
  const expiringAlertsQ = useExpiringAlerts(user?.id, !!user?.id);
  const [alertaParaRenovar, setAlertaParaRenovar] = useState<ExpiringReservationAlert | null>(null);
  const [filtro, setFiltro] = useState<"ativas" | ReservaStatus>("ativas");
  const [searchQuery, setSearchQuery] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [alvoVisualizacaoComprovante, setAlvoVisualizacaoComprovante] = useState<string | null>(
    null,
  );
  const [reservaParaReagendar, setReservaParaReagendar] = useState<Reserva | null>(null);
  const [reservaCreditoParaEditar, setReservaCreditoParaEditar] = useState<Reserva | null>(null);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchCancel, setConfirmBatchCancel] = useState(false);
  const cancelarLote = useCancelReservasBatch();

  useEffect(() => {
    if (!user?.id) return;
    const userNotifs = getNotifications(user.id);
    if (userNotifs.length > 0) {
      setNotifications(userNotifs);
      const unread = userNotifs.filter((n) => !n.read);
      unread.forEach((n) => {
        toast.success(n.message, { duration: 6000 });
      });
      markNotificationsAsRead(user.id);
    }
  }, [user]);

  const salas = salasQ.data ?? [];
  const unidades = unidadesQ.data ?? [];
  const minhasReservas = useMemo(
    () => (reservasQ.data ?? []).filter((r) => r.profissional_id === user?.id),
    [reservasQ.data, user?.id],
  );

  const lista = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return minhasReservas
      .filter((r) => {
        if (filtro === "ativas") return r.status !== "cancelada";
        return r.status === filtro;
      })
      .filter((r) => !de || r.data >= de)
      .filter((r) => !ate || r.data <= ate)
      .filter((r) => {
        if (!query) return true;
        const sala = salas.find((s) => s.id === r.sala_id);
        const unidade = unidades.find((u) => u.id === r.unidade_id || u.id === sala?.unidade_id);
        const nomeSala = (sala?.nome || "").toLowerCase();
        const nomeUnidade = (unidade?.nome || "").toLowerCase();
        const obs = (r.observacoes || "").toLowerCase();
        const motivo = (r.motivo_negacao || "").toLowerCase();
        const dataFormatada = formatarData(r.data).toLowerCase();
        const horario = `${r.hora_inicio} ${r.hora_fim}`.toLowerCase();
        const recorrencia = formatRecorrencia(r.recorrencia).toLowerCase();

        return (
          nomeSala.includes(query) ||
          nomeUnidade.includes(query) ||
          obs.includes(query) ||
          motivo.includes(query) ||
          dataFormatada.includes(query) ||
          r.data.includes(query) ||
          horario.includes(query) ||
          recorrencia.includes(query)
        );
      })
      .sort((a, b) => (b.data + b.hora_inicio).localeCompare(a.data + a.hora_inicio));
  }, [minhasReservas, filtro, de, ate, searchQuery, salas, unidades]);

  const totalItems = lista.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(currentPage, 1), totalPages);

  const paginatedLista = useMemo(() => {
    const startIndex = (safePage - 1) * pageSize;
    return lista.slice(startIndex, startIndex + pageSize);
  }, [lista, safePage, pageSize]);

  const temFiltroAtivo = searchQuery.trim() !== "" || de !== "" || ate !== "";

  const isReservaCancelavelPeloLocatario = (r: Reserva) => {
    if (r.status === "pendente" || r.status === "reagendar") return true;
    if (r.status === "aprovada") return isReservaComMaisDe24h(r.data, r.hora_inicio);
    return false;
  };

  const cancelaveisNaLista = useMemo(
    () => lista.filter(isReservaCancelavelPeloLocatario),
    [lista],
  );

  const selectedCancelableIds = useMemo(
    () =>
      selectedIds.filter((id) => {
        const res = minhasReservas.find((r) => r.id === id);
        return res && isReservaCancelavelPeloLocatario(res);
      }),
    [selectedIds, minhasReservas],
  );

  const handleBatchCancel = async () => {
    if (selectedCancelableIds.length === 0) return;
    await cancelarLote.mutateAsync(selectedCancelableIds);
    setSelectedIds([]);
    setConfirmBatchCancel(false);
  };

  return (
    <AppShell
      title="Minhas reservas"
      description={`Histórico e status das suas solicitações · ${totalItems} reserva(s)`}
      actions={
        selectedCancelableIds.length > 0 ? (
          <Button
            size="sm"
            variant="destructive"
            onClick={() => setConfirmBatchCancel(true)}
            disabled={cancelarLote.isPending}
          >
            Cancelar {selectedCancelableIds.length} selecionada(s)
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <ExpiringReservationsAlert
          alerts={expiringAlertsQ.data ?? []}
          onRenew={(alert) => setAlertaParaRenovar(alert)}
        />

        {notifications.length > 0 && (
          <div className="space-y-2">
            {notifications.map((n) => (
              <Alert key={n.id} className="bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                <BellRing className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <AlertTitle className="font-semibold text-emerald-800 dark:text-emerald-200">Notificação de Cancelamento</AlertTitle>
                <AlertDescription className="text-emerald-700 dark:text-emerald-300">
                  {n.message}
                </AlertDescription>
              </Alert>
            ))}
          </div>
        )}

        <Alert className="bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400">
          <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle className="font-semibold text-amber-700 dark:text-amber-300">Aviso importante</AlertTitle>
          <AlertDescription className="text-amber-600/90 dark:text-amber-400/90">
            Reservas feitas com <strong>pacote de créditos</strong> podem ser editadas ou canceladas diretamente (com estorno automático de créditos) até 24h antes do horário. Reservas <strong>avulsas</strong> aprovadas exigem solicitação ao administrador com no mínimo 24h de antecedência.
          </AlertDescription>
        </Alert>

        <Tabs
          value={filtro}
          onValueChange={(v) => {
            setFiltro(v as "ativas" | ReservaStatus);
            setCurrentPage(1);
          }}
        >
          <TabsList className="flex-wrap">
            {filtros.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {f.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {/* Barra de Pesquisa e Filtro por Datas */}
        <div className="grid gap-4 rounded-xl border border-border bg-card p-4 shadow-soft md:grid-cols-12 items-end">
          <div className="space-y-2 md:col-span-6">
            <Label htmlFor="search-minhas">Pesquisar</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                id="search-minhas"
                placeholder="Buscar por sala, unidade, data, horário ou observação..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-9 pr-4 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 md:col-span-3">
            <Label htmlFor="de-minhas">De</Label>
            <Input
              id="de-minhas"
              type="date"
              value={de}
              onChange={(e) => {
                setDe(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="space-y-2 md:col-span-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="ate-minhas">Até</Label>
              {temFiltroAtivo && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setDe("");
                    setAte("");
                    setCurrentPage(1);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline font-medium"
                >
                  <X className="size-3" /> Limpar filtros
                </button>
              )}
            </div>
            <Input
              id="ate-minhas"
              type="date"
              value={ate}
              onChange={(e) => {
                setAte(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>

        {reservasQ.isLoading ? (
          <LoadingState />
        ) : reservasQ.error ? (
          <ErrorState message={reservasQ.error.message} />
        ) : lista.length === 0 ? (
          <EmptyState
            title="Nenhuma reserva encontrada"
            description="Ajuste o filtro ou solicite uma nova sala."
          />
        ) : (
          <>
            {cancelaveisNaLista.length > 0 && (
              <div className="flex items-center gap-2 px-4 py-3 bg-muted/30 border border-border rounded-xl text-sm justify-between shadow-soft">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="select-all-minhas"
                    checked={
                      selectedCancelableIds.length === cancelaveisNaLista.length &&
                      cancelaveisNaLista.length > 0
                    }
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setSelectedIds(cancelaveisNaLista.map((r) => r.id));
                      } else {
                        setSelectedIds([]);
                      }
                    }}
                  />
                  <Label
                    htmlFor="select-all-minhas"
                    className="cursor-pointer font-medium text-foreground select-none"
                  >
                    Selecionar todas as {cancelaveisNaLista.length} reservas disponíveis para cancelamento
                  </Label>
                </div>
                {selectedCancelableIds.length > 0 && (
                  <div className="flex items-center gap-3">
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-7 text-xs"
                      onClick={() => setConfirmBatchCancel(true)}
                      disabled={cancelarLote.isPending}
                    >
                      Cancelar {selectedCancelableIds.length} selecionada(s)
                    </Button>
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
            )}

            <ul className="space-y-3">
              {paginatedLista.map((r) => {
                const sala = salas.find((s) => s.id === r.sala_id);
                const unidade = unidades.find((u) => u.id === r.unidade_id || u.id === sala?.unidade_id);
                const podeSolicitarCancelamento = r.status === "aprovada" || r.status === "pendente";
                const temMaisDe24h = isReservaComMaisDe24h(r.data, r.hora_inicio);
                const bloqueadoPor24h = r.status === "aprovada" && !temMaisDe24h;
                const podeSelecionar = isReservaCancelavelPeloLocatario(r);
                const isSelected = selectedCancelableIds.includes(r.id);

                return (
                  <li
                    key={r.id}
                    className={`rounded-xl border p-4 shadow-soft transition-colors flex gap-3.5 items-start ${
                      isSelected
                        ? "border-primary/45 bg-primary/5"
                        : "border-border bg-card"
                    }`}
                  >
                    <Checkbox
                      className="mt-1"
                      checked={isSelected}
                      disabled={!podeSelecionar}
                      onCheckedChange={(checked) => {
                        setSelectedIds((prev) =>
                          checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                        );
                      }}
                    />
                    <div className="flex flex-wrap items-start justify-between gap-3 flex-1 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-card-foreground">
                            {sala?.nome ?? "Sala removida"}{" "}
                            <span className="font-normal text-muted-foreground">
                              · {unidade?.nome ?? "—"}
                            </span>
                          </p>
                          {r.paid_with_credits && (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1 text-[10px]">
                              <Coins className="size-3" /> Crédito ({r.credit_hours_used || 1}h)
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {formatarData(r.data)} · {r.hora_inicio}–{r.hora_fim} ·{" "}
                          <span>{formatRecorrencia(r.recorrencia)}</span>
                        </p>
                        {r.observacoes ? (
                          <p className="mt-2 text-xs text-muted-foreground">{r.observacoes}</p>
                        ) : null}
                        {r.status === "reagendar" ? (
                          <p className="mt-2 rounded-md border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs text-purple-700 dark:text-purple-300 font-medium">
                            Data atingida por feriado/fechamento da unidade. Esta reserva precisa ser reagendada junto à administração ou cancelada.
                          </p>
                        ) : null}
                        {r.status === "negada" && r.motivo_negacao ? (
                          <p className="mt-2 rounded-md border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                            Motivo da negação: {r.motivo_negacao}
                          </p>
                        ) : null}
                        {r.comprovante &&
                        r.comprovante !== "empty" &&
                        r.comprovante !== "credito_pacote" ? (
                          <button
                            type="button"
                            onClick={() => setAlvoVisualizacaoComprovante(r.id)}
                            className="inline-flex items-center gap-1.5 text-xs text-primary font-medium hover:underline bg-primary/5 hover:bg-primary/10 border border-primary/20 px-2.5 py-1 rounded-md mt-2 transition-colors"
                          >
                            <FileText className="size-3.5" />
                            Ver comprovante de pagamento
                          </button>
                        ) : null}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={r.status} />
                          {r.paid_with_credits && r.status === "aprovada" && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!temMaisDe24h}
                              onClick={() => setReservaCreditoParaEditar(r)}
                              className="gap-1.5 h-8 text-xs"
                              title={
                                !temMaisDe24h
                                  ? "Reservas com menos de 24h de antecedência ficam travadas para edição."
                                  : "Editar horário, sala ou duração da reserva com crédito"
                              }
                            >
                              <Pencil className="size-3.5" />
                              Editar
                            </Button>
                          )}
                          {r.status === "reagendar" && (
                            <Button
                              variant="default"
                              size="sm"
                              className="bg-purple-600 hover:bg-purple-700 text-white gap-1.5 h-8 text-xs"
                              onClick={() => setReservaParaReagendar(r)}
                            >
                              <CalendarIcon className="size-3.5" />
                              Reagendar Reserva
                            </Button>
                          )}
                          {podeSolicitarCancelamento && (
                            <CancelarReservaButton reserva={r} size="sm" />
                          )}
                        </div>
                        {bloqueadoPor24h && (
                          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                            Reserva travada (&lt; 24h de antecedência)
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {totalPages > 1 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
                <div>
                  Exibindo <strong>{(safePage - 1) * pageSize + 1}</strong> a{" "}
                  <strong>{Math.min(safePage * pageSize, totalItems)}</strong> de{" "}
                  <strong>{totalItems}</strong> reserva(s)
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
      </div>

      <ReceiptViewerDialog
        open={!!alvoVisualizacaoComprovante}
        onOpenChange={(v) => !v && setAlvoVisualizacaoComprovante(null)}
        reservaId={alvoVisualizacaoComprovante}
        reservas={minhasReservas}
        salas={salasQ.data ?? []}
        unidades={unidadesQ.data ?? []}
        usuarios={user ? [user] : []}
        onNavigateReservaId={(id) => setAlvoVisualizacaoComprovante(id)}
      />

      {reservaParaReagendar && (
        <ReservaFormDialog
          open={!!reservaParaReagendar}
          onOpenChange={(v) => !v && setReservaParaReagendar(null)}
          unidades={unidades}
          salas={salas}
          usuarios={user ? [user] : []}
          reservas={reservasQ.data ?? []}
          reserva={reservaParaReagendar}
          modoReagendamento={true}
        />
      )}

      {reservaCreditoParaEditar && (
        <ReservaFormDialog
          open={!!reservaCreditoParaEditar}
          onOpenChange={(v) => !v && setReservaCreditoParaEditar(null)}
          unidades={unidades}
          salas={salas}
          usuarios={user ? [user] : []}
          reservas={reservasQ.data ?? []}
          reserva={reservaCreditoParaEditar}
          modoReagendamento={false}
        />
      )}

      {alertaParaRenovar && (
        <ReservaFormDialog
          open={!!alertaParaRenovar}
          onOpenChange={(v) => !v && setAlertaParaRenovar(null)}
          unidades={unidades}
          salas={salas}
          usuarios={user ? [user] : []}
          reservas={reservasQ.data ?? []}
          preset={{
            unidade_id: alertaParaRenovar.unitId ? String(alertaParaRenovar.unitId) : undefined,
            sala_id: String(alertaParaRenovar.roomId),
            data: alertaParaRenovar.nextStartDate,
            hora_inicio: alertaParaRenovar.horaInicio,
            hora_fim: alertaParaRenovar.horaFim,
            recorrencia: alertaParaRenovar.recorrencia,
            profissional_id: String(alertaParaRenovar.userId),
          }}
        />
      )}

      <ConfirmDialog
        open={confirmBatchCancel}
        onOpenChange={setConfirmBatchCancel}
        title={`Cancelar ${selectedCancelableIds.length} reserva(s) selecionada(s)?`}
        description="Reservas pendentes ou feitas com créditos (> 24h) serão canceladas imediatamente (com estorno automático dos créditos). Reservas avulsas já aprovadas (> 24h) serão enviadas para solicitação de cancelamento junto à administração."
        confirmLabel="Confirmar cancelamento em massa"
        destructive
        onConfirm={handleBatchCancel}
      />
    </AppShell>
  );
}
