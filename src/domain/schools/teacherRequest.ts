/**
 * Módulo Escolas, etapa 1 (03/12/2026; plano em `docs/context/community-estudo.md` §13.6): pedido para ser professor, aprovado pelo dono
 * no Admin. Só professor aprovado cria turmas (etapa 2). O plano grátis de escola pública é decidido pelo dono na aprovação.
 */
export const BR_STATES = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"] as const;
export type SchoolNetwork = "public" | "private";
export type TeacherStatus = "pending" | "approved" | "rejected";

export interface TeacherRequestForm { fullName: string; schoolName: string; network: SchoolNetwork; city: string; state: string; message: string }
export interface TeacherRequest extends TeacherRequestForm { status: TeacherStatus; publicPlan: boolean; requestedAt: string; decidedAt: string | null; revision: number }
export interface AdminTeacherRequest extends TeacherRequest { userId: string; username: string | null }

/** O que está errado no formulário, na ordem em que aparece; null quando pode enviar. As mesmas regras do servidor. */
export function teacherRequestProblem(form: TeacherRequestForm): string | null {
  const length = (value: string) => value.trim().length;
  if (length(form.fullName) < 3 || length(form.fullName) > 120) return "Escreva seu nome completo.";
  if (length(form.schoolName) < 3 || length(form.schoolName) > 160) return "Escreva o nome da escola.";
  if (form.network !== "public" && form.network !== "private") return "Diga se a escola é pública ou particular.";
  if (length(form.city) < 2 || length(form.city) > 80) return "Escreva a cidade da escola.";
  if (!(BR_STATES as readonly string[]).includes(form.state.trim().toUpperCase())) return "Escolha o estado (UF).";
  if (form.message.length > 600) return "A mensagem passa de 600 letras.";
  return null;
}

const text = (value: unknown, max: number) => typeof value === "string" && value.length <= max ? value : null;
export function parseTeacherRequest(raw: unknown): TeacherRequest | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  const fullName = text(v.fullName, 120), schoolName = text(v.schoolName, 160), city = text(v.city, 80), state = text(v.state, 2), message = text(v.message, 600);
  if (!fullName || !schoolName || !city || !state || message === null) return null;
  if (v.network !== "public" && v.network !== "private") return null;
  if (v.status !== "pending" && v.status !== "approved" && v.status !== "rejected") return null;
  if (typeof v.publicPlan !== "boolean" || typeof v.requestedAt !== "string" || !(v.decidedAt === null || typeof v.decidedAt === "string")) return null;
  if (!Number.isSafeInteger(v.revision) || (v.revision as number) < 1) return null;
  return { fullName, schoolName, network: v.network, city, state, message, status: v.status, publicPlan: v.publicPlan, requestedAt: v.requestedAt, decidedAt: v.decidedAt as string | null, revision: v.revision as number };
}

export function parseAdminTeacherRequests(raw: unknown): AdminTeacherRequest[] | null {
  if (!Array.isArray(raw)) return null;
  const list: AdminTeacherRequest[] = [];
  for (const item of raw) {
    const base = parseTeacherRequest(item), v = item as Record<string, unknown>;
    if (!base || typeof v.userId !== "string" || !(v.username === null || typeof v.username === "string")) return null;
    list.push({ ...base, userId: v.userId, username: v.username as string | null });
  }
  return list;
}

export const TEACHER_STATUS_TEXT: Record<TeacherStatus, string> = {
  pending: "Pedido enviado. O Aldus confere e responde por aqui.",
  approved: "Você é professor no Aldus. As turmas chegam na próxima etapa.",
  rejected: "O pedido não foi aprovado. Você pode corrigir os dados e pedir de novo.",
};
