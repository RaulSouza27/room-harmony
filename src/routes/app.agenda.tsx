import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRightLeft, Building2, Calendar, CalendarDays, CalendarRange, Eye, FileText, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AvailabilityGrid, type SlotInfo } from "@/components/AvailabilityGrid";
import { PixKeyDisplay } from "@/components/PixKeyDisplay";
import { MonthlyCalendarView } from "@/components/MonthlyCalendarView";
import { YearlyCalendarView } from "@/components/YearlyCalendarView";
import {
  AprovacaoActions,
  CancelarReservaButton,
  ExcluirReservaButton,
} from "@/components/ReservaActions";
import { ReservaFormDialog } from "@/components/ReservaFormDialog";
import { ReservaEspecialDialog } from "@/components/ReservaEspecialDialog";
import { ReceiptViewerDialog } from "@/components/ReceiptViewerDialog";
import { ReservaDetailDialog } from "@/components/ReservaDetailDialog";
import { TransferirHorarioDialog } from "@/components/TransferirHorarioDialog";
import { ErrorState, LoadingState, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useReservas, useSalas, useUnidades, useUsuarios } from "@/hooks/useApi";
import { formatarDataLonga, formatarMesAno, hojeISO, formatRecorrencia } from "@/lib/format";
import type { Reserva } from "@/types";

export const Route = createFileRoute("/app/agenda")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Disponibilidade de salas — Clínica Escuta" },
      {
        name: "description",
        content:
          "Grade de disponibilidade das salas por unidade, dia, mês ou ano: livre, pendente ou ocupado.",
      },
      { property: "og:title", content: "Disponibilidade de salas — Clínica Escuta" },
      {
        property: "og:description",
        content: "Consulte livre, pendente e ocupado em todas as unidades.",
      },
    ],
  }),
  component: AgendaPage,
});

type ModoVisao = "diario" | "mensal" | "anual";

function AgendaPage() {
  const { user, isAdmin } = useAuth();
  const [modoVisao, setModoVisao] = useState<ModoVisao>("diario");
  const [unidadeFiltro, setUnidadeFiltro] = useState("");
  const [data, setData] = useState(hojeISO());

  const hojeDate = new Date();
  const [ano, setAno] = useState(hojeDate.getFullYear());
  const [mes, setMes] = useState(hojeDate.getMonth() + 1); // 1..12

  const unidadesQ = useUnidades();
  const salasQ = useSalas();
  const usuariosQ = useUsuarios();

  const unidades = unidadesQ.data ?? [];
  const salas = salasQ.data ?? [];
  const usuarios = usuariosQ.data ?? [];

  const unidadesVisiveis = useMemo(
    () =>
      unidades.filter(
        (u) =>
          isAdmin || !user?.unidades || user.unidades.length === 0 || user.unidades.includes(u.id),
      ),
    [unidades, isAdmin, user],
  );

  const unidadeSelecionada = useMemo(() => {
    if (unidadeFiltro && unidadesVisiveis.some((u) => u.id === unidadeFiltro)) {
      return unidadeFiltro;
    }
    return "";
  }, [unidadeFiltro, unidadesVisiveis]);

  const dateFilters = useMemo(() => {
    if (modoVisao === "diario") {
      return {
        startDate: data,
        endDate: data,
        unitId: unidadeSelecionada || undefined,
      };
    }
    if (modoVisao === "mensal") {
      const start = `${ano}-${String(mes).padStart(2, "0")}-01`;
      const lastDay = new Date(ano, mes, 0).getDate();
      const end = `${ano}-${String(mes).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      return {
        startDate: start,
        endDate: end,
        unitId: unidadeSelecionada || undefined,
      };
    }
    return {
      startDate: `${ano}-01-01`,
      endDate: `${ano}-12-31`,
      unitId: unidadeSelecionada || undefined,
    };
  }, [modoVisao, data, ano, mes, unidadeSelecionada]);

  const reservasQ = useReservas(dateFilters, !!unidadeSelecionada);
  const reservas = reservasQ.data ?? [];

  const [preset, setPreset] = useState<SlotInfo | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [especialOpen, setEspecialOpen] = useState(false);
  const [detalhe, setDetalhe] = useState<Reserva | null>(null);
  const [horaSlotClicado, setHoraSlotClicado] = useState<string | null>(null);
  const [transferindoReserva, setTransferindoReserva] = useState<Reserva | null>(null);
  const [editando, setEditando] = useState<Reserva | null>(null);
  const [detalheCompleto, setDetalheCompleto] = useState<Reserva | null>(null);
  const [alvoVisualizacaoComprovante, setAlvoVisualizacaoComprovante] = useState<string | null>(
    null,
  );

  const salasVisiveis = salas.filter(
    (s) =>
      unidadesVisiveis.some((u) => u.id === s.unidade_id) &&
      s.unidade_id === unidadeSelecionada,
  );

  const idsSalasVisiveis = useMemo(() => new Set(salasVisiveis.map((s) => s.id)), [salasVisiveis]);

  const reservasFiltradas = useMemo(
    () => reservas.filter((r) => idsSalasVisiveis.has(r.sala_id)),
    [reservas, idsSalasVisiveis],
  );

  const reservasDoDia = reservasFiltradas.filter((r) => r.data === data);
  const loading =
    unidadesQ.isLoading ||
    salasQ.isLoading ||
    (!!unidadeSelecionada && reservasQ.isLoading);
  const error =
    unidadesQ.error ??
    salasQ.error ??
    (unidadeSelecionada ? reservasQ.error : null);

  function handleSlot(slot: SlotInfo) {
    if (slot.tipo === "reserva") {
      if (!isAdmin && slot.reserva.profissional_id !== user?.id) {
        return;
      }
      setHoraSlotClicado(slot.hora);
      setDetalhe(slot.reserva);
      return;
    }
    setPreset(slot);
    setFormOpen(true);
  }

  function handleSelectDayFromMonth(dataISO: string) {
    setData(dataISO);
    const [y, m] = dataISO.split("-").map(Number);
    if (y && m) {
      setAno(y);
      setMes(m);
    }
    setModoVisao("diario");
  }

  function handleSelectMonthFromYear(mesSelecionado: number) {
    setMes(mesSelecionado);
    setModoVisao("mensal");
  }

  function handleDataChange(novaData: string) {
    setData(novaData);
    if (novaData) {
      const [y, m] = novaData.split("-").map(Number);
      if (y && m) {
        setAno(y);
        setMes(m);
      }
    }
  }

  function handlePrevMonth() {
    if (mes === 1) {
      setMes(12);
      setAno((a) => a - 1);
    } else {
      setMes((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (mes === 12) {
      setMes(1);
      setAno((a) => a + 1);
    } else {
      setMes((m) => m + 1);
    }
  }

  function handleToday() {
    const hoje = hojeISO();
    setData(hoje);
    const d = new Date();
    setAno(d.getFullYear());
    setMes(d.getMonth() + 1);
  }

  const nomeSala = (id: string) => salas.find((s) => s.id === id)?.nome ?? "—";
  const nomeUnidade = (id: string) => unidades.find((u) => u.id === id)?.nome ?? "—";
  const nomeProf = (id: string) => usuarios.find((u) => u.id === id)?.nome ?? "—";

  const descricaoHeader =
    modoVisao === "diario"
      ? formatarDataLonga(data)
      : modoVisao === "mensal"
        ? formatarMesAno(ano, mes)
        : `Ano de ${ano}`;

  return (
    <AppShell
      title={isAdmin ? "Agenda geral" : "Disponibilidade"}
      description={descricaoHeader}
      actions={
        isAdmin ? (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
            onClick={() => setEspecialOpen(true)}
          >
            <Sparkles className="size-4 text-amber-500" />
            Reserva Especial (Admin)
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {/* Filtros e Modos de Visão */}
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-soft sm:flex-row sm:items-end sm:justify-between">
          <div className="grid gap-4 sm:flex sm:items-end flex-1">
            <div className="space-y-2 min-w-[200px]">
              <Label>Unidade</Label>
              <Select value={unidadeSelecionada} onValueChange={setUnidadeFiltro}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a unidade" />
                </SelectTrigger>
                <SelectContent>
                  {unidadesVisiveis.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {modoVisao === "diario" && (
              <div className="space-y-2 min-w-[170px]">
                <Label htmlFor="data">Data</Label>
                <Input
                  id="data"
                  type="date"
                  value={data}
                  onChange={(e) => handleDataChange(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Seletor de Modo de Visão */}
            <Tabs
              value={modoVisao}
              onValueChange={(v) => setModoVisao(v as ModoVisao)}
              className="w-auto"
            >
              <TabsList className="grid grid-cols-3 w-[240px]">
                <TabsTrigger value="diario" className="gap-1 text-xs">
                  <Calendar className="size-3.5" /> Dia
                </TabsTrigger>
                <TabsTrigger value="mensal" className="gap-1 text-xs">
                  <CalendarDays className="size-3.5" /> Mês
                </TabsTrigger>
                <TabsTrigger value="anual" className="gap-1 text-xs">
                  <CalendarRange className="size-3.5" /> Ano
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <Button
              variant="outline"
              onClick={() => {
                setPreset(null);
                setFormOpen(true);
              }}
            >
              {isAdmin ? "Nova reserva" : "Solicitar reserva"}
            </Button>
          </div>
        </div>

        {!unidadeSelecionada ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-primary/35 bg-primary/5 px-6 py-14 text-center shadow-soft">
            <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Building2 className="size-6" />
            </div>
            <h3 className="text-base font-semibold text-foreground">
              Selecione uma unidade para visualizar a agenda
            </h3>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Para exibir as salas e os horários disponíveis, escolha primeiro uma unidade no seletor acima{unidadesVisiveis.length > 0 ? " ou clique em uma das unidades abaixo:" : "."}
            </p>
            {unidadesVisiveis.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {unidadesVisiveis.map((u) => (
                  <Button
                    key={u.id}
                    type="button"
                    variant="outline"
                    onClick={() => setUnidadeFiltro(u.id)}
                    className="gap-2 border-primary/30 bg-background hover:bg-primary hover:text-primary-foreground"
                  >
                    <Building2 className="size-4" />
                    {u.nome}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ) : loading ? (
          <LoadingState label="Carregando dados de disponibilidade..." />
        ) : error ? (
          <ErrorState message={error.message} />
        ) : modoVisao === "diario" ? (
          <AvailabilityGrid
            salas={salasVisiveis}
            unidades={unidades}
            reservas={reservasDoDia}
            usuarios={usuarios}
            onSlotClick={handleSlot}
            data={data}
            isAdmin={isAdmin}
          />
        ) : modoVisao === "mensal" ? (
          <MonthlyCalendarView
            ano={ano}
            mes={mes}
            salas={salasVisiveis}
            unidades={unidades}
            reservas={reservasFiltradas}
            usuarios={usuarios}
            onSelectDay={handleSelectDayFromMonth}
            onPrevMonth={handlePrevMonth}
            onNextMonth={handleNextMonth}
            onToday={handleToday}
          />
        ) : (
          <YearlyCalendarView
            ano={ano}
            salas={salasVisiveis}
            reservas={reservasFiltradas}
            onSelectMonth={handleSelectMonthFromYear}
            onPrevYear={() => setAno((a) => a - 1)}
            onNextYear={() => setAno((a) => a + 1)}
            onCurrentYear={() => setAno(hojeDate.getFullYear())}
          />
        )}
      </div>


      <ReservaFormDialog
        open={formOpen}
        onOpenChange={(v) => {
          setFormOpen(v);
          if (!v) setPreset(null);
        }}
        unidades={unidades}
        salas={salas}
        usuarios={usuarios}
        reservas={reservas}
        preset={
          preset
            ? {
                unidade_id: preset.sala.unidade_id,
                sala_id: preset.sala.id,
                data,
                hora_inicio: preset.hora,
              }
            : { unidade_id: unidadeSelecionada, data }
        }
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

      <Dialog open={!!detalhe} onOpenChange={(v) => !v && setDetalhe(null)}>
        <DialogContent className="sm:max-w-md">
          {detalhe ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {nomeSala(detalhe.sala_id)} <StatusBadge status={detalhe.status} />
                </DialogTitle>
                <DialogDescription>
                  {nomeUnidade(detalhe.unidade_id)} · {formatarDataLonga(detalhe.data)} ·{" "}
                  {detalhe.hora_inicio}–{detalhe.hora_fim}
                </DialogDescription>
              </DialogHeader>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Profissional</dt>
                  <dd className="text-right font-medium">{nomeProf(detalhe.profissional_id)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Tipo de Reserva</dt>
                  <dd className="text-right">{formatRecorrencia(detalhe.recorrencia)}</dd>
                </div>
                {detalhe.observacoes ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Observações</dt>
                    <dd className="text-right">{detalhe.observacoes}</dd>
                  </div>
                ) : null}
              </dl>
              {salas.find((s) => s.id === detalhe.sala_id)?.pix_key ? (
                <PixKeyDisplay
                  pixKey={salas.find((s) => s.id === detalhe.sala_id)?.pix_key}
                  label="Chave PIX da Sala"
                />
              ) : null}
              {detalhe.comprovante && detalhe.comprovante !== "empty" ? (
                <div className="mt-3 border-t border-border pt-3 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    Comprovante de pagamento anexado
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAlvoVisualizacaoComprovante(detalhe.id);
                    }}
                    className="gap-1.5 text-xs font-medium text-primary border-primary/30 hover:bg-primary/10"
                  >
                    <FileText className="size-3.5" />
                    Ver comprovante
                  </Button>
                </div>
              ) : null}

              {isAdmin ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setDetalheCompleto(detalhe);
                      setDetalhe(null);
                    }}
                    className="gap-1.5"
                  >
                    <Eye className="size-3.5" />
                    Ver perfil completo
                  </Button>
                  {detalhe.status === "pendente" ? (
                    <AprovacaoActions reserva={detalhe} reservas={reservas} compact />
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditando(detalhe);
                      setDetalhe(null);
                    }}
                  >
                    Editar
                  </Button>
                  {detalhe.status !== "cancelada" && detalhe.status !== "negada" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                      onClick={() => {
                        setTransferindoReserva(detalhe);
                        setDetalhe(null);
                      }}
                    >
                      <ArrowRightLeft className="size-3.5" />
                      Transferir Horário
                    </Button>
                  ) : null}
                  {detalhe.status !== "cancelada" ? (
                    <CancelarReservaButton reserva={detalhe} />
                  ) : null}
                  <ExcluirReservaButton reserva={detalhe} />
                </div>
              ) : detalhe.profissional_id === user?.id &&
                detalhe.status !== "cancelada" &&
                detalhe.data >= hojeISO() ? (
                <div className="border-t border-border pt-4 flex items-center justify-between gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setDetalheCompleto(detalhe);
                      setDetalhe(null);
                    }}
                    className="gap-1.5"
                  >
                    <Eye className="size-3.5" />
                    Detalhes
                  </Button>
                  <CancelarReservaButton reserva={detalhe} label="Cancelar minha reserva" />
                </div>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <ReceiptViewerDialog
        open={!!alvoVisualizacaoComprovante}
        onOpenChange={(v) => !v && setAlvoVisualizacaoComprovante(null)}
        reservaId={alvoVisualizacaoComprovante}
        reservas={reservasDoDia}
        salas={salas}
        unidades={unidades}
        usuarios={usuarios}
        onNavigateReservaId={(id) => setAlvoVisualizacaoComprovante(id)}
      />

      <ReservaDetailDialog
        open={!!detalheCompleto}
        onOpenChange={(v) => !v && setDetalheCompleto(null)}
        reserva={detalheCompleto}
        sala={salas.find((s) => s.id === detalheCompleto?.sala_id)}
        unidade={unidades.find((u) => u.id === detalheCompleto?.unidade_id)}
        usuario={usuarios.find((u) => u.id === detalheCompleto?.profissional_id)}
      />
      <ReservaEspecialDialog
        open={especialOpen}
        onOpenChange={setEspecialOpen}
        unidades={unidades}
        salas={salas}
        usuarios={usuarios}
      />
      <TransferirHorarioDialog
        open={!!transferindoReserva}
        onOpenChange={(v) => {
          if (!v) {
            setTransferindoReserva(null);
            setHoraSlotClicado(null);
          }
        }}
        reserva={transferindoReserva}
        initialSlotHora={horaSlotClicado}
        sala={salas.find((s) => s.id === transferindoReserva?.sala_id)}
        unidade={unidades.find((u) => u.id === transferindoReserva?.unidade_id)}
        usuarios={usuarios}
      />
    </AppShell>
  );
}
