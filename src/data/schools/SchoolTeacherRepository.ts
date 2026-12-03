import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/src/data/remote/supabase";
import { AdminTeacherRequest, parseAdminTeacherRequests, parseTeacherRequest, TeacherRequest, TeacherRequestForm } from "@/src/domain/schools/teacherRequest";

/** Pedido de professor e decisão do dono (03/12/2026). Só as funções do servidor: a tabela é fechada para leitura e escrita diretas. */
export class SchoolTeacherRepository {
  constructor(private readonly client: SupabaseClient | null = supabase) {}

  private async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this.client) throw new Error("Sem conexão com o servidor do Aldus.");
    const { data, error } = await this.client.rpc(name, args);
    if (error) throw new Error(/already approved/.test(error.message) ? "Você já é professor aprovado." : /active account/.test(error.message) ? "Sua conta precisa estar ativa." : "Não foi possível falar com o servidor. Tente de novo.");
    return data;
  }

  async mine(): Promise<TeacherRequest | null> {
    const data = await this.call("school_my_teacher", {});
    return data === null ? null : parseTeacherRequest(data) ?? (() => { throw new Error("Resposta inválida do servidor."); })();
  }

  async request(form: TeacherRequestForm): Promise<TeacherRequest> {
    const data = await this.call("school_request_teacher", { p_full_name: form.fullName, p_school_name: form.schoolName, p_network: form.network,
      p_city: form.city, p_state: form.state.trim().toUpperCase(), p_message: form.message });
    const parsed = parseTeacherRequest(data);
    if (!parsed) throw new Error("Resposta inválida do servidor.");
    return parsed;
  }

  async adminList(status: "pending" | "approved" | "rejected" | "all"): Promise<AdminTeacherRequest[]> {
    const parsed = parseAdminTeacherRequests(await this.call("school_admin_teachers", { p_status: status }));
    if (!parsed) throw new Error("Resposta inválida do servidor.");
    return parsed;
  }

  async adminDecide(input: { requestId: string; userId: string; revision: number; decision: "approve" | "reject" | "revoke"; publicPlan: boolean; reason: string }): Promise<{ ok: boolean; code?: string }> {
    const data = await this.call("school_admin_decide", { p_request_id: input.requestId, p_user: input.userId, p_expected_revision: input.revision,
      p_decision: input.decision, p_public_plan: input.publicPlan, p_reason: input.reason }) as { ok?: unknown; code?: unknown } | null;
    return { ok: data?.ok === true, ...(typeof data?.code === "string" ? { code: data.code } : {}) };
  }
}

export const schoolTeachers = new SchoolTeacherRepository();
