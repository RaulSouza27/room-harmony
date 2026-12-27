import {BACKEND_URL} from '@/config/api';
import type {BusinessHours, ChangelogRelease, Complaint, ComplaintPage, ComplaintQuota, ComplaintStats, CreditPackage, CreditPackageStats, CreditTransaction, CreditTransactionPage, ExpiringReservationAlert, Holiday, NovaReserva, Profession, Reserva, ReservaStatus, Sala, TransferReservationHoursInput, Unidade, User} from '@/types';

import {createAuditLog} from './auditService';
import {overlaps, readDB, uid, writeDB} from './db';

export const defaultBusinessHours = (): BusinessHours => ({
  '0': {ativo: false, abertura: null, fechamento: null},
  '1': {ativo: true, abertura: '08:00', fechamento: '18:00'},
  '2': {ativo: true, abertura: '08:00', fechamento: '18:00'},
  '3': {ativo: true, abertura: '08:00', fechamento: '18:00'},
  '4': {ativo: true, abertura: '08:00', fechamento: '18:00'},
  '5': {ativo: true, abertura: '08:00', fechamento: '18:00'},
  '6': {ativo: true, abertura: '08:00', fechamento: '12:00'},
});

/**
 * Camada de serviço mockada. As assinaturas imitam uma API REST
 * (GET /reservas, POST /reservas, PATCH /reservas/:id ...) para
 * facilitar a substituição por fetch real no futuro.
 */
const delay = (ms = 260) => new Promise((r) => setTimeout(r, ms));

function getHeaders(): HeadersInit {
  const token = typeof window !== 'undefined' ?
      window.localStorage.getItem('clinica-salas-jwt') :
      null;
  return {
    'Content-Type': 'application/json',
    ...(token ? {Authorization: `Bearer ${token}`} : {}),
  };
}

/* ------------------------------- Auth ------------------------------- */
export async function login(email: string, senha: string): Promise<User> {
  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({email, password: senha}),
    });
  } catch (error) {
    console.error('Erro de conexão com o backend:', error);
    throw new Error(
        'Não foi possível conectar ao servidor. Por favor, verifique se o backend está ativo e rodando.',
    );
  }

  if (response.status === 403) {
    throw new Error('Usuário inativo. Procure o administrador.');
  }
  if (response.status === 401) {
    throw new Error('E-mail ou senha inválidos.');
  }
  if (!response.ok) {
    throw new Error(
        'Erro no servidor ao realizar login. Tente novamente mais tarde.');
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    console.error('Erro ao analisar resposta JSON:', error);
    throw new Error('Resposta inválida recebida do servidor.');
  }

  if (!data || !data.token) {
    throw new Error(
        data?.message || 'Credenciais ou resposta do servidor incorretas.');
  }

  const papel = data.accessLevel === 'admin' ? 'ADMINISTRADOR' : 'LOCADOR';

  const user: User = {
    id: data.id ? String(data.id) : data.username || email,
    nome: data.username || 'Usuário',
    email: data.email || email,
    senha: '',
    papel,
    status: 'ativo',
    telefone: data.phone || '',
    foto: data.photo || '',
    unidades: [],
    professionId: data.professionId,
    mustCompleteTour: data.mustCompleteTour || false,
    firstLogin: data.firstLogin || false,
    cpf: data.cpf || '',
    endereco: data.address || '',
    cep: data.cep || '',
    boardNumber: data.boardNumber || '',
  };

  const db = readDB();
  const index = db.users.findIndex(
      (u) => u.email && user.email &&
          u.email.toLowerCase() === user.email.toLowerCase(),
  );
  if (index > -1) {
    db.users[index] = {...db.users[index], ...user};
  } else {
    db.users.push(user);
  }
  writeDB(db);

  window.localStorage.setItem('clinica-salas-jwt', data.token);

  return user;
}

export async function getUser(id: string): Promise<User|undefined> {
  await delay(80);
  return readDB().users.find((u) => u.id === id);
}

/* ----------------------------- Unidades ----------------------------- */
export async function listUnidades(): Promise<Unidade[]> {
  const response = await fetch(`${BACKEND_URL}/units/readAll`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar unidades.');
  }
  const data = await response.json();
  return data.map(
      (item: any) => ({
        id: String(item.id),
        nome: item.name,
        endereco: item.address,
        status: item.status ? 'ativa' : 'inativa',
        business_hours: item.businessHours || defaultBusinessHours(),
      }));
}

export async function saveUnidade(input: Omit<Unidade, 'id'>&
                                  {id?: string}): Promise<Unidade> {
  const body = {
    name: input.nome,
    address: input.endereco,
    status: input.status === 'ativa',
    businessHours: input.business_hours || defaultBusinessHours(),
  };

  const url =
      input.id ? `${BACKEND_URL}/units/${input.id}` : `${BACKEND_URL}/units`;
  const method = input.id ? 'PUT' : 'POST';

  const response = await fetch(url, {
    method,
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao salvar unidade.');
  }

  const data = await response.json();
  return {
    id: String(data.id),
    nome: data.name,
    endereco: data.address,
    status: data.status ? 'ativa' : 'inativa',
    business_hours:
        data.businessHours || input.business_hours || defaultBusinessHours(),
  };
}

export async function deleteUnidade(id: string): Promise<void> {
  const db = readDB();
  if (db.salas.some((s) => s.unidade_id === id))
    throw new Error('Existem salas vinculadas a esta unidade.');

  const response = await fetch(`${BACKEND_URL}/units/${id}`, {
    method: 'DELETE',
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao excluir unidade.');
  }
}

/* ------------------------------- Salas ------------------------------ */
export async function listSalas(): Promise<Sala[]> {
  const response = await fetch(`${BACKEND_URL}/rooms/readAll`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar salas.');
  }
  const data = await response.json();
  return data.map((item: any) => ({
                    id: String(item.id),
                    unidade_id: String(item.unitId),
                    nome: item.name,
                    descricao: item.description || '',
                    pix_key: item.pixKey || '',
                    status: item.status ? 'ativa' : 'inativa',
                    fotos: item.photos || [],
                    photoCount: item.photoCount ?? (item.photos?.length || 0),
                  }));
}

export async function getSala(id: string): Promise<Sala> {
  const response = await fetch(`${BACKEND_URL}/rooms/${id}`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar detalhes da sala.');
  }
  const data = await response.json();
  return {
    id: String(data.id),
    unidade_id: String(data.unitId),
    nome: data.name,
    descricao: data.description || '',
    pix_key: data.pixKey || '',
    status: data.status ? 'ativa' : 'inativa',
    fotos: data.photos || [],
    photoCount: data.photoCount ?? (data.photos?.length || 0),
  };
}

export async function getSalaFoto(
    id: string,
    index: number,
    ): Promise<{photo: string; index: number; total: number}> {
  const response = await fetch(`${BACKEND_URL}/rooms/${id}/photo/${index}`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar foto da sala.');
  }
  return response.json();
}

export async function saveSala(input: Omit<Sala, 'id'>&
                               {id?: string}): Promise<Sala> {
  const isUpdate = !!input.id;
  const url =
      isUpdate ? `${BACKEND_URL}/rooms/${input.id}` : `${BACKEND_URL}/rooms`;
  const method = isUpdate ? 'PUT' : 'POST';

  const body = {
    name: input.nome,
    unitId: Number(input.unidade_id),
    status: input.status === 'ativa',
    description: input.descricao,
    comments: '',
    pixKey: input.pix_key ?? '',
    photos: input.fotos || [],
  };

  const response = await fetch(url, {
    method,
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao salvar sala.');
  }

  const data = await response.json();
  return {
    id: String(data.id),
    unidade_id: String(data.unitId),
    nome: data.name,
    descricao: data.description || '',
    pix_key: data.pixKey || '',
    status: data.status ? 'ativa' : 'inativa',
    fotos: data.photos || [],
    photoCount: data.photoCount ?? (data.photos?.length || 0),
  };
}

export async function deleteSala(id: string): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/rooms/${id}`, {
    method: 'DELETE',
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao excluir sala.');
  }

  // Sincronizar reservas no localStorage para evitar inconsistências
  const db = readDB();
  db.reservas = db.reservas.filter((r) => r.sala_id !== id);
  writeDB(db);
}

/* --------------------------- Profissionais -------------------------- */
export async function listUsuarios(): Promise<User[]> {
  const response = await fetch(`${BACKEND_URL}/users`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar profissionais.');
  }
  const data = await response.json();
  return data.map(
      (item: any) => ({
        id: String(item.id),
        nome: item.username,
        email: item.email,
        senha: '',
        papel: item.accessLevel === 'admin' ? 'ADMINISTRADOR' : 'LOCADOR',
        status: item.status ? 'ativo' : 'inativo',
        telefone: item.phone || '',
        especialidade: item.specialty || '',
        foto: item.photo || '',
        unidades: item.units || [],
        professionId: item.professionId,
        mustCompleteTour: item.mustCompleteTour || false,
        firstLogin: item.firstLogin !== undefined ?
            item.firstLogin :
            (item.isFirstLogin || false),
        cpf: item.cpf || '',
        endereco: item.address || '',
        cep: item.cep || '',
        boardNumber: item.boardNumber || '',
      }));
}

export async function getUsuarioDetail(id: string): Promise<User> {
  const response = await fetch(`${BACKEND_URL}/users/${id}`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar perfil do usuário.');
  }
  const item = await response.json();
  return {
    id: String(item.id),
    nome: item.username,
    email: item.email,
    senha: '',
    papel: item.accessLevel === 'admin' ? 'ADMINISTRADOR' : 'LOCADOR',
    status: item.status ? 'ativo' : 'inativo',
    telefone: item.phone || '',
    especialidade: item.specialty || '',
    foto: item.photo || '',
    unidades: item.units || [],
    professionId: item.professionId,
    mustCompleteTour: item.mustCompleteTour || false,
    firstLogin: item.firstLogin !== undefined ? item.firstLogin :
                                                (item.isFirstLogin || false),
    cpf: item.cpf || '',
    endereco: item.address || '',
    cep: item.cep || '',
    boardNumber: item.boardNumber || '',
  };
}

export async function saveUsuario(input: Partial<User>&
                                  {id?: string}): Promise<User> {
  const isUpdate = !!input.id;
  const url =
      isUpdate ? `${BACKEND_URL}/users/${input.id}` : `${BACKEND_URL}/users`;
  const method = isUpdate ? 'PUT' : 'POST';

  const body = {
    username: input.nome,
    email: input.email,
    password: input.senha,
    accessLevel: input.papel ?
        (input.papel === 'ADMINISTRADOR' ? 'admin' : 'psi') :
        undefined,
    status: input.status !== undefined ? input.status === 'ativo' : undefined,
    phone: input.telefone,
    specialty: input.especialidade,
    photo: input.foto,
    units: input.unidades,
    professionId: input.professionId !== undefined &&
            input.professionId !== null && Number(input.professionId) !== 0 ?
        Number(input.professionId) :
        null,
    cpf: input.cpf,
    address: input.endereco,
    cep: input.cep,
    boardNumber: input.boardNumber,
  };

  const response = await fetch(url, {
    method,
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao salvar profissional.');
  }

  const data = await response.json();
  return {
    id: String(data.id),
    nome: data.username,
    email: data.email,
    senha: '',
    papel: data.accessLevel === 'admin' ? 'ADMINISTRADOR' : 'LOCADOR',
    status: data.status ? 'ativo' : 'inativo',
    telefone: data.phone || '',
    especialidade: data.specialty || '',
    foto: data.photo || '',
    unidades: data.units || [],
    professionId: data.professionId,
    mustCompleteTour: data.mustCompleteTour || false,
    firstLogin: data.firstLogin !== undefined ? data.firstLogin :
                                                (data.isFirstLogin || false),
    cpf: data.cpf || '',
    endereco: data.address || '',
    cep: data.cep || '',
    boardNumber: data.boardNumber || '',
  };
}

export async function softDeleteUsuario(
    id: string, novoStatus: 'ativo'|'inativo', usuario?: User): Promise<void> {
  const isAtivo = novoStatus === 'ativo';

  let success = false;
  if (!isAtivo) {
    try {
      const deleteRes = await fetch(`${BACKEND_URL}/users/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      if (deleteRes.ok) {
        success = true;
      }
    } catch {
      // Se falhar o DELETE REST direto, fallback para alteração de status via
      // PUT
    }
  }

  if (!success) {
    const response = await fetch(`${BACKEND_URL}/users/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({status: isAtivo}),
    });

    if (!response.ok) {
      throw new Error(
          `Falha ao ${isAtivo ? 'ativar' : 'inativar'} o profissional.`);
    }
  }

  // Registrar na auditoria
  await createAuditLog({
    action: isAtivo ? 'ATIVACAO_USUARIO' : 'INATIVACAO_USUARIO',
    targetType: 'USUARIO',
    targetId: String(id),
    targetName: usuario?.nome || `Profissional #${id}`,
    details: `Status do profissional ${
        usuario?.nome || `#${id}`} alterado para ${novoStatus.toUpperCase()}.`,
  });
}


export async function resetPassword(id: string): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/users/${id}/reset-password`, {
    method: 'POST',
    headers: getHeaders(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao resetar senha.');
  }
}

export async function changePassword(
    id: string, password: string): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/users/${id}/first-login`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify({password}),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao alterar senha.');
  }
}

export async function changePasswordFirstLogin(
    id: string, newPassword: string): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/users/${id}/first-login`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify({password: newPassword}),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
        errorText || 'Falha ao redefinir a senha no primeiro login.');
  }

  // Update in local DB as well so frontend cache/mock stays in sync
  const db = readDB();
  const index = db.users.findIndex((u) => u.id === id);
  if (index > -1) {
    db.users[index].senha = newPassword;
    db.users[index].firstLogin = false;
    writeDB(db);
  }
}

/* ------------------------------ Reservas ---------------------------- */
export interface ReservaFilters {
  startDate?: string|undefined;
  endDate?: string|undefined;
  userId?: string|undefined;
  roomId?: string|undefined;
  unitId?: string|undefined;
  status?: string|undefined;
  includeReceipt?: boolean|undefined;
}

export async function listReservas(filters?: ReservaFilters):
    Promise<Reserva[]> {
  const params = new URLSearchParams();
  if (filters?.startDate) params.append('startDate', filters.startDate);
  if (filters?.endDate) params.append('endDate', filters.endDate);
  if (filters?.userId) params.append('userId', filters.userId);
  if (filters?.roomId) params.append('roomId', filters.roomId);
  if (filters?.unitId && filters.unitId !== 'todas' &&
      !isNaN(Number(filters.unitId))) {
    params.append('unitId', filters.unitId);
  }
  if (filters?.status) params.append('status', filters.status);
  if (filters?.includeReceipt) params.append('includeReceipt', 'true');

  const queryString = params.toString();
  const url = `${BACKEND_URL}/reservations/readAll${
      queryString ? `?${queryString}` : ''}`;

  const response = await fetch(url, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar reservas.');
  }
  const data = await response.json();
  return data.map((item: any) => {
    return {
      id: String(item.id),
      sala_id: String(item.roomsId),
      unidade_id: item.unitId ? String(item.unitId) : '',
      profissional_id: String(item.userId),
      data: item.data,
      hora_inicio: item.horaInicio.slice(0, 5),
      hora_fim: item.horaFim.slice(0, 5),
      status: item.statusString || 'pendente',
      criado_em: new Date().toISOString(),
      observacoes: item.description || '',
      motivo_negacao: item.motivoNegacao || '',
      aprovado_por: item.aprovadoPor || '',
      recorrencia: item.recorrencia || 'unica',
      comprovante: item.depositImage || '',
      paid_with_credits: Boolean(item.paidWithCredits),
      credit_hours_used: Number(item.creditHoursUsed ?? 0),
    };
  });
}

export async function getReservaReceipt(id: string): Promise<string> {
  const response = await fetch(`${BACKEND_URL}/reservations/${id}/receipt`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar comprovante.');
  }
  const data = await response.json();
  return data.depositImage || '';
}

export async function listExpiringAlerts(
    userId?: string,
    ): Promise<ExpiringReservationAlert[]> {
  const params = new URLSearchParams();
  if (userId) params.append('userId', userId);
  const queryString = params.toString();
  const url = `${BACKEND_URL}/reservations/expiring-alerts${
      queryString ? `?${queryString}` : ''}`;

  const response = await fetch(url, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar alertas de expiração de reservas.');
  }
  return response.json();
}

export async function getPendingReservationsCount(): Promise<number> {
  const response = await fetch(`${BACKEND_URL}/reservations/pending-count`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    return 0;
  }
  const data = await response.json();
  return Number(data.count ?? 0);
}

/** Conflitos que ocupam o horário (aprovadas e pendentes). */
export function findConflitos(
    reservas: Reserva[],
    input: {
      sala_id: string; data: string; hora_inicio: string; hora_fim: string;
      ignoreId?: string;
    },
) {
  return reservas.filter(
      (r) => r.id !== input.ignoreId && r.sala_id === input.sala_id &&
          r.data === input.data &&
          (r.status === 'aprovada' || r.status === 'pendente') &&
          overlaps(
                 input.hora_inicio, input.hora_fim, r.hora_inicio, r.hora_fim),
  );
}

export async function createReserva(input: NovaReserva): Promise<Reserva> {
  const body = {
    roomsId: Number(input.sala_id),
    userId: Number(input.profissional_id),
    data: input.data,
    horaInicio: input.hora_inicio.length === 5 ? `${input.hora_inicio}:00` :
                                                 input.hora_inicio,
    horaFim: input.hora_fim.length === 5 ? `${input.hora_fim}:00` :
                                           input.hora_fim,
    depositImage: input.comprovante || 'empty',
    description: input.observacoes || '',
    statusString: input.status || 'pendente',
    motivoNegacao: '',
    aprovadoPor: '',
    recorrencia: input.recorrencia || 'unica',
    paidWithCredits: Boolean(input.paid_with_credits),
  };

  const response = await fetch(`${BACKEND_URL}/reservations`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao criar reserva.');
  }

  const data = await response.json();
  let unidadeId = data.unitId ? String(data.unitId) : (input.unidade_id || '');
  if (!unidadeId) {
    const rooms = await listSalas();
    const room = rooms.find((r) => r.id === String(data.roomsId));
    unidadeId = room ? room.unidade_id : '';
  }

  return {
    id: String(data.id),
    sala_id: String(data.roomsId),
    unidade_id: unidadeId,
    profissional_id: String(data.userId),
    data: data.data,
    hora_inicio: data.horaInicio.slice(0, 5),
    hora_fim: data.horaFim.slice(0, 5),
    status: data.statusString || 'pendente',
    criado_em: new Date().toISOString(),
    observacoes: data.description || '',
    motivo_negacao: data.motivoNegacao || '',
    aprovado_por: data.aprovadoPor || '',
    recorrencia: data.recorrencia || 'unica',
    comprovante: data.depositImage || '',
    paid_with_credits: Boolean(data.paidWithCredits),
    credit_hours_used: Number(data.creditHoursUsed ?? 0),
  };
}

export async function updateReserva(
    id: string, patch: Partial<Reserva>): Promise<Reserva> {
  const body: any = {};
  if (patch.sala_id !== undefined) body.roomsId = Number(patch.sala_id);
  if (patch.profissional_id !== undefined)
    body.userId = Number(patch.profissional_id);
  if (patch.data !== undefined) body.data = patch.data;
  if (patch.hora_inicio !== undefined) {
    body.horaInicio = patch.hora_inicio.length === 5 ?
        `${patch.hora_inicio}:00` :
        patch.hora_inicio;
  }
  if (patch.hora_fim !== undefined) {
    body.horaFim =
        patch.hora_fim.length === 5 ? `${patch.hora_fim}:00` : patch.hora_fim;
  }
  if (patch.observacoes !== undefined) body.description = patch.observacoes;
  if (patch.status !== undefined) body.statusString = patch.status;
  if (patch.motivo_negacao !== undefined)
    body.motivoNegacao = patch.motivo_negacao;
  if (patch.aprovado_por !== undefined) body.aprovadoPor = patch.aprovado_por;
  if (patch.recorrencia !== undefined) body.recorrencia = patch.recorrencia;
  if (patch.comprovante !== undefined) body.depositImage = patch.comprovante;

  const response = await fetch(`${BACKEND_URL}/reservations/${id}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao atualizar reserva.');
  }

  const data = await response.json();
  let unidadeId = data.unitId ? String(data.unitId) : (patch.unidade_id || '');
  if (!unidadeId) {
    const rooms = await listSalas();
    const room = rooms.find((r) => r.id === String(data.roomsId));
    unidadeId = room ? room.unidade_id : '';
  }

  return {
    id: String(data.id),
    sala_id: String(data.roomsId),
    unidade_id: unidadeId,
    profissional_id: String(data.userId),
    data: data.data,
    hora_inicio: data.horaInicio.slice(0, 5),
    hora_fim: data.horaFim.slice(0, 5),
    status: data.statusString || 'pendente',
    criado_em: new Date().toISOString(),
    observacoes: data.description || '',
    motivo_negacao: data.motivoNegacao || '',
    aprovado_por: data.aprovadoPor || '',
    recorrencia: data.recorrencia || 'unica',
    comprovante: data.depositImage || '',
    paid_with_credits: Boolean(data.paidWithCredits),
    credit_hours_used: Number(data.creditHoursUsed ?? 0),
  };
}

export async function setStatusReserva(
    id: string,
    status: ReservaStatus,
    extra?: {motivo_negacao?: string; aprovado_por?: string},
    ): Promise<Reserva> {
  return updateReserva(id, {status, ...extra});
}

export async function deleteReserva(id: string): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/reservations/${id}`, {
    method: 'DELETE',
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao excluir reserva.');
  }
}

export async function deleteReservasBatch(ids: string[]): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/reservations/delete-batch`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(ids.map(Number)),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao excluir reservas em lote.');
  }
}

export async function cancelReservasBatch(ids: string[]): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/reservations/cancel-batch`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(ids.map(Number)),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao cancelar reservas em lote.');
  }
}

/* ----------------------------- Profissões --------------------------- */
export async function listProfessions(): Promise<Profession[]> {
  const response = await fetch(`${BACKEND_URL}/profissions/readAll`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar profissões.');
  }
  const data = await response.json();
  return data.map((item: any) => ({
                    id: item.id,
                    profission: item.profission,
                  }));
}

export async function saveProfession(input: {id?: number; profission: string}):
    Promise<Profession> {
  const url = input.id ? `${BACKEND_URL}/profissions/${input.id}` :
                         `${BACKEND_URL}/profissions`;
  const method = input.id ? 'PUT' : 'POST';

  const response = await fetch(url, {
    method,
    headers: getHeaders(),
    body: JSON.stringify({
      id: input.id,
      profission: input.profission,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao salvar profissão.');
  }

  // Se for PUT (update), o backend retorna status 200 OK sem corpo
  // (ResponseEntity.ok().build()) Se for POST (save), retorna a entidade criada
  if (method === 'PUT') {
    return {
      id: input.id!,
      profission: input.profission,
    };
  }

  const data = await response.json();
  return {
    id: data.id,
    profission: data.profission,
  };
}

export async function deleteProfession(id: number): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/profissions/${id}`, {
    method: 'DELETE',
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao excluir profissão.');
  }
}

export async function completeTour(id: string): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/users/${id}/completed-tour`, {
    method: 'PUT',
    headers: getHeaders(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao concluir o tour.');
  }

  // Update in local DB as well so frontend cache stays in sync
  const db = readDB();
  const index = db.users.findIndex((u) => u.id === id);
  if (index > -1) {
    db.users[index].mustCompleteTour = false;
    writeDB(db);
  }
}

/* ------------------------------- Holidays ------------------------------- */
export async function listHolidays(unitId?: string|number): Promise<Holiday[]> {
  try {
    const url = unitId ? `${BACKEND_URL}/holidays?unitId=${unitId}` :
                         `${BACKEND_URL}/holidays`;
    const response = await fetch(url, {
      headers: getHeaders(),
    });
    if (response.ok) {
      const data = await response.json();
      return data.map((item: any) => ({
                        id: item.id,
                        name: item.name,
                        startDate: item.startDate,
                        endDate: item.endDate,
                        unitId: item.unitId,
                        unitName: item.unitName,
                        description: item.description,
                        status: item.status !== undefined ? item.status : true,
                      }));
    }
  } catch (error) {
    console.warn(
        'Falha ao buscar feriados do backend, usando DB local fallback', error);
  }

  const db = readDB();
  return (db.holidays || []).filter((h) => {
    if (!unitId) return true;
    return !h.unitId || String(h.unitId) === String(unitId);
  });
}

export async function saveHoliday(input: {
  id?: number; name: string; startDate: string;
  endDate?: string;
  unitId?: number | null;
  description?: string;
  status?: boolean;
}): Promise<Holiday> {
  const url = input.id ? `${BACKEND_URL}/holidays/${input.id}` :
                         `${BACKEND_URL}/holidays`;
  const method = input.id ? 'PUT' : 'POST';

  const response = await fetch(url, {
    method,
    headers: getHeaders(),
    body: JSON.stringify({
      id: input.id,
      name: input.name,
      startDate: input.startDate,
      endDate: input.endDate || input.startDate,
      unitId: input.unitId ?? null,
      description: input.description ?? '',
      status: input.status ?? true,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao salvar feriado.');
  }

  const data = await response.json();

  // Sync to local DB
  const db = readDB();
  if (!db.holidays) db.holidays = [];
  const index = db.holidays.findIndex((h) => h.id === data.id);
  if (index > -1) {
    db.holidays[index] = data;
  } else {
    db.holidays.push(data);
  }
  writeDB(db);

  return data;
}

export async function deleteHoliday(id: number): Promise<void> {
  const response = await fetch(`${BACKEND_URL}/holidays/${id}`, {
    method: 'DELETE',
    headers: getHeaders(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao excluir feriado.');
  }

  const db = readDB();
  if (db.holidays) {
    db.holidays = db.holidays.filter((h) => h.id !== id);
    writeDB(db);
  }
}

/* ----------------------------- Fale Conosco ---------------------------- */
export async function getComplaintQuota(): Promise<ComplaintQuota> {
  const response = await fetch(`${BACKEND_URL}/complaints/quota`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao consultar limite diário do Fale Conosco.');
  }
  const data = await response.json();
  return {
    used: Number(data.used ?? 0),
    limit: Number(data.limit ?? 3),
    remaining: Number(data.remaining ?? 3),
  };
}

export async function createComplaint(input: {
  complaints: string; anonymous: boolean;
}): Promise<ComplaintQuota&{success: boolean}> {
  const response = await fetch(`${BACKEND_URL}/complaints`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      complaints: input.complaints.trim(),
      anonymous: input.anonymous,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
        errorText || 'Falha ao enviar manifestação para o Fale Conosco.');
  }

  const data = await response.json();
  return {
    success: Boolean(data.success ?? true),
    used: Number(data.used ?? 0),
    limit: Number(data.limit ?? 3),
    remaining: Number(data.remaining ?? 0),
  };
}

function mapComplaintItem(item: any): Complaint {
  return {
    id: item.id,
    userId: item.userId ?? null,
    userName: item.userName ||
        (item.userId ? `Profissional #${item.userId}` : 'Anônimo'),
    userEmail: item.userEmail ?? null,
    userPhone: item.userPhone ?? null,
    anonymous: item.anonymous ?? item.userId == null,
    complaints: item.complaints || '',
    solved: Boolean(item.solved),
    resolutionNotes: item.resolutionNotes ?? null,
    resolvedBy: item.resolvedBy ?? null,
    resolvedAt: item.resolvedAt ?? null,
    createdAt: item.createdAt || '',
  };
}

export async function listMyComplaints(): Promise<Complaint[]> {
  const response = await fetch(`${BACKEND_URL}/complaints/my`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar suas manifestações.');
  }
  const data = await response.json();
  return data.map(mapComplaintItem);
}

export async function listMyComplaintsPaged(
    params: {page: number; size: number;}): Promise<ComplaintPage> {
  const query = new URLSearchParams({
    page: String(params.page),
    size: String(params.size),
  });
  const response =
      await fetch(`${BACKEND_URL}/complaints/my/paged?${query.toString()}`, {
        headers: getHeaders(),
      });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar suas manifestações.');
  }
  const data = await response.json();
  return {
    content: (data.content || []).map(mapComplaintItem),
    totalElements: Number(data.totalElements ?? 0),
    totalPages: Math.max(1, Number(data.totalPages ?? 1)),
    number: Number(data.number ?? params.page),
    size: Number(data.size ?? params.size),
  };
}

export async function getComplaintStats(): Promise<ComplaintStats> {
  const response = await fetch(`${BACKEND_URL}/complaints/stats`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar indicadores do Fale Conosco.');
  }
  const data = await response.json();
  return {
    total: Number(data.total ?? 0),
    pending: Number(data.pending ?? 0),
    solved: Number(data.solved ?? 0),
  };
}

export async function listComplaintsPaged(
    params: {page: number; size: number; search?: string; solved?: boolean;}):
    Promise<ComplaintPage> {
  const query = new URLSearchParams({
    page: String(params.page),
    size: String(params.size),
  });
  if (params.search && params.search.trim()) {
    query.append('search', params.search.trim());
  }
  if (params.solved !== undefined) {
    query.append('solved', String(params.solved));
  }
  const response =
      await fetch(`${BACKEND_URL}/complaints/paged?${query.toString()}`, {
        headers: getHeaders(),
      });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar registros do Fale Conosco.');
  }
  const data = await response.json();
  return {
    content: (data.content || []).map(mapComplaintItem),
    totalElements: Number(data.totalElements ?? 0),
    totalPages: Math.max(1, Number(data.totalPages ?? 1)),
    number: Number(data.number ?? params.page),
    size: Number(data.size ?? params.size),
  };
}

export async function listComplaints(): Promise<Complaint[]> {
  const response = await fetch(`${BACKEND_URL}/complaints/readAll`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar registros do Fale Conosco.');
  }
  const data = await response.json();
  return data.map(mapComplaintItem);
}

export async function updateComplaintSolved(
    id: number,
    solved: boolean,
    resolutionNotes?: string,
    ): Promise<Complaint> {
  const response = await fetch(`${BACKEND_URL}/complaints/${id}/solved`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify({
      solved,
      ...(resolutionNotes !== undefined ? {resolutionNotes} : {}),
    }),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao atualizar status da manifestação.');
  }
  const item = await response.json();
  return mapComplaintItem(item);
}

/* ------------------------ Créditos (Pacotes 12h) -------------------- */
function mapCreditPackage(item: any): CreditPackage {
  return {
    id: Number(item.id),
    userId: Number(item.userId),
    userName: item.userName || `Profissional #${item.userId}`,
    userEmail: item.userEmail ?? null,
    userPhone: item.userPhone ?? null,
    unitId: Number(item.unitId),
    unitName: item.unitName || `Unidade #${item.unitId}`,
    totalCredits: Number(item.totalCredits ?? 12),
    remainingCredits: Number(item.remainingCredits ?? 0),
    receiptImage: item.receiptImage || 'empty',
    status: item.status || 'PENDING',
    rejectionReason: item.rejectionReason ?? null,
    createdAt: item.createdAt || '',
    reviewedAt: item.reviewedAt ?? null,
    reviewedByUserId: item.reviewedByUserId ?? null,
    reviewedByName: item.reviewedByName ?? null,
    expiresAt: item.expiresAt ?? null,
  };
}

function mapCreditTransaction(item: any): CreditTransaction {
  return {
    id: Number(item.id),
    packageId: Number(item.packageId),
    userId: Number(item.userId),
    userName: item.userName || `Profissional #${item.userId}`,
    userEmail: item.userEmail ?? null,
    unitId: Number(item.unitId),
    unitName: item.unitName || `Unidade #${item.unitId}`,
    reservationId: item.reservationId != null ? Number(item.reservationId) : null,
    type: item.type || 'USO_RESERVA',
    amount: Number(item.amount ?? 0),
    balanceAfter: Number(item.balanceAfter ?? 0),
    description: item.description || '',
    performedByUserId: item.performedByUserId ?? null,
    performedByName: item.performedByName ?? null,
    createdAt: item.createdAt || '',
  };
}

export async function createCreditPackageRequest(input: {
  unitId: number;
  receiptImage: string;
}): Promise<CreditPackage> {
  const response = await fetch(`${BACKEND_URL}/credits/packages`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao enviar solicitação de pacote de créditos.');
  }
  const data = await response.json();
  return mapCreditPackage(data);
}

export async function listMyCreditPackages(): Promise<CreditPackage[]> {
  const response = await fetch(`${BACKEND_URL}/credits/packages/my`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar seus pacotes de créditos.');
  }
  const data = await response.json();
  return (data || []).map(mapCreditPackage);
}

export async function getCreditPackageStats(): Promise<CreditPackageStats> {
  const response = await fetch(`${BACKEND_URL}/credits/packages/stats`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar estatísticas de pacotes.');
  }
  const data = await response.json();
  return {
    pending: Number(data.pending ?? 0),
    approved: Number(data.approved ?? 0),
    rejected: Number(data.rejected ?? 0),
    expired: Number(data.expired ?? 0),
    total: Number(data.total ?? 0),
  };
}

export async function listAllCreditPackages(params?: {
  status?: string;
  unitId?: number;
  userId?: number;
}): Promise<CreditPackage[]> {
  const query = new URLSearchParams();
  if (params?.status && params.status !== 'ALL') query.append('status', params.status);
  if (params?.unitId) query.append('unitId', String(params.unitId));
  if (params?.userId) query.append('userId', String(params.userId));
  const qs = query.toString();
  const response = await fetch(`${BACKEND_URL}/credits/packages${qs ? `?${qs}` : ''}`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar solicitações de pacotes.');
  }
  const data = await response.json();
  return (data || []).map(mapCreditPackage);
}

export async function getCreditPackageReceipt(id: number): Promise<string> {
  const response = await fetch(`${BACKEND_URL}/credits/packages/${id}/receipt`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error('Falha ao carregar comprovante do pacote.');
  }
  const data = await response.json();
  return data.receiptImage || '';
}

export async function approveCreditPackage(id: number): Promise<CreditPackage> {
  const response = await fetch(`${BACKEND_URL}/credits/packages/${id}/approve`, {
    method: 'PUT',
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao aprovar pacote de créditos.');
  }
  const data = await response.json();
  return mapCreditPackage(data);
}

export async function rejectCreditPackage(
  id: number,
  rejectionReason?: string,
): Promise<CreditPackage> {
  const response = await fetch(`${BACKEND_URL}/credits/packages/${id}/reject`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify({ rejectionReason: rejectionReason?.trim() || null }),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao rejeitar pacote de créditos.');
  }
  const data = await response.json();
  return mapCreditPackage(data);
}

export async function listMyCreditTransactions(params?: {
  unitId?: number;
  type?: string;
  startDate?: string;
  endDate?: string;
}): Promise<CreditTransaction[]> {
  const query = new URLSearchParams();
  if (params?.unitId) query.append('unitId', String(params.unitId));
  if (params?.type && params.type !== 'ALL') query.append('type', params.type);
  if (params?.startDate) query.append('startDate', params.startDate);
  if (params?.endDate) query.append('endDate', params.endDate);
  const qs = query.toString();
  const response = await fetch(`${BACKEND_URL}/credits/transactions/my${qs ? `?${qs}` : ''}`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar extrato de créditos.');
  }
  const data = await response.json();
  return (data || []).map(mapCreditTransaction);
}

export async function listAllCreditTransactionsPaged(params: {
  page: number;
  size: number;
  userId?: number;
  unitId?: number;
  type?: string;
  startDate?: string;
  endDate?: string;
}): Promise<CreditTransactionPage> {
  const query = new URLSearchParams({
    page: String(params.page),
    size: String(params.size),
  });
  if (params.userId) query.append('userId', String(params.userId));
  if (params.unitId) query.append('unitId', String(params.unitId));
  if (params.type && params.type !== 'ALL') query.append('type', params.type);
  if (params.startDate) query.append('startDate', params.startDate);
  if (params.endDate) query.append('endDate', params.endDate);

  const response = await fetch(`${BACKEND_URL}/credits/transactions?${query.toString()}`, {
    headers: getHeaders(),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Falha ao carregar extrato geral de créditos.');
  }
  const data = await response.json();
  return {
    content: (data.content || []).map(mapCreditTransaction),
    totalElements: Number(data.totalElements ?? 0),
    totalPages: Math.max(1, Number(data.totalPages ?? 1)),
    number: Number(data.number ?? params.page),
    size: Number(data.size ?? params.size),
  };
}

/* ------------------ Transferência de Horário de Turno ------------------ */
export async function transferReservaHours(
    input: TransferReservationHoursInput,
    ): Promise<Reserva> {
  const response = await fetch(
      `${BACKEND_URL}/reservations/${input.reservaId}/transfer-hours`,
      {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          targetUserId: Number(input.targetUserId),
          slots: input.slots,
          observacoes: input.observacoes || '',
        }),
      },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
        errorText || 'Falha ao transferir horário(s) para o profissional.');
  }

  const data = await response.json();
  return {
    id: String(data.id),
    sala_id: String(data.roomsId),
    unidade_id: data.unitId ? String(data.unitId) : '',
    profissional_id: String(data.userId),
    data: data.data,
    hora_inicio: data.horaInicio.slice(0, 5),
    hora_fim: data.horaFim.slice(0, 5),
    status: data.statusString || 'aprovada',
    criado_em: new Date().toISOString(),
    observacoes: data.description || '',
    motivo_negacao: data.motivoNegacao || '',
    aprovado_por: data.aprovadoPor || '',
    recorrencia: data.recorrencia || 'unica',
    comprovante: data.depositImage || '',
  };
}

/* ------------------------------ Changelog ------------------------------ */
export async function getAppVersion(): Promise<string> {
  try {
    const response = await fetch(`${BACKEND_URL}/version`);
    if (!response.ok) return '';
    const data = await response.json();
    return data.version || '';
  } catch {
    return '';
  }
}

export async function listChangelog(
    audience?: 'ADMIN'|'LOCADOR',
    ): Promise<ChangelogRelease[]> {
  const params = new URLSearchParams();
  if (audience) params.append('audience', audience);
  const qs = params.toString();
  const response = await fetch(
      `${BACKEND_URL}/changelog${qs ? `?${qs}` : ''}`,
      {
        headers: getHeaders(),
      },
  );
  if (!response.ok) {
    throw new Error('Falha ao carregar novidades da versão.');
  }
  return response.json();
}
