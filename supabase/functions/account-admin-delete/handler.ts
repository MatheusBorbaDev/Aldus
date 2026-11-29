// Server-only deletion of another account by the OWNER (owner's request, 29/11/2026). The database decides: the caller's own session is
// forwarded to aldus_account_delete_authorize, which checks OWNER, live session, TOTP from the last 10 minutes, typed confirmation and
// that the target is already paused or banned, then locks the account. Only after that the service role (which exists only here)
// removes the private files, verifies nothing is left and deletes the Auth user; rows and the audit entry follow in one transaction.
// A failure in the middle keeps the account locked, so the OWNER can retry. Never logs or returns personal data.
type Env = (name: string) => string | undefined;
type ClientFactory = (url: string, key: string, options: Record<string, unknown>) => any;
type ListFiles = (storage: any, userId: string) => Promise<string[]>;

const headers = {
  "content-type": "application/json", "access-control-allow-origin": "*",
  "access-control-allow-headers": "apikey, authorization, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS", "cache-control": "no-store", "x-content-type-options": "nosniff",
};
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });
const fail = (status: number, error: string) => reply(status, { error });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFUSALS = ["conflict", "forbidden_or_mfa", "invalid", "rate_limit", "deleting", "state", "confirmation"];

interface DeleteCommand { requestId: string; target: string; revision: number; reason: string; confirmation: string }

async function readCommand(request: Request): Promise<DeleteCommand> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new Error("body");
  const text = await request.text();
  if (text.length > 4096) throw new Error("body");
  const body = JSON.parse(text) as Partial<DeleteCommand>;
  if (typeof body.requestId !== "string" || !UUID.test(body.requestId) || typeof body.target !== "string" || !UUID.test(body.target)
    || !Number.isSafeInteger(body.revision) || typeof body.reason !== "string" || typeof body.confirmation !== "string") throw new Error("body");
  // Storage folders are case sensitive: always the canonical lower case id.
  return { ...(body as DeleteCommand), target: body.target.toLowerCase(), requestId: body.requestId.toLowerCase() };
}

export function createAccountAdminDeleteHandler(createClient: ClientFactory, env: Env, listFiles: ListFiles, bucket: string) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return fail(405, "method");
    const url = env("SUPABASE_URL"), serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
    let publicKey = env("SUPABASE_ANON_KEY");
    if (!publicKey) { try { publicKey = JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default; } catch { publicKey = undefined; } }
    if (!url || !serviceKey || !publicKey) return fail(503, "unavailable");
    const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) return fail(401, "session");
    let command: DeleteCommand;
    try { command = await readCommand(request); } catch { return fail(400, "body"); }

    const auth = { persistSession: false, autoRefreshToken: false };
    // The caller's session, never the service role: the database sees who is asking.
    const caller = createClient(url, publicKey, { auth, global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: decision, error: decisionError } = await caller.rpc("aldus_account_delete_authorize", {
      p_request_id: command.requestId, p_target: command.target, p_expected_revision: command.revision,
      p_reason: command.reason, p_confirmation: command.confirmation,
    });
    if (decisionError) return fail(decisionError.code === "42501" ? 403 : 503, decisionError.code === "42501" ? "forbidden_or_mfa" : "unavailable");
    if (decision?.ok !== true) return fail(409, REFUSALS.includes(decision?.code) ? decision.code : "invalid");

    const admin = createClient(url, serviceKey, { auth });
    const storage = admin.storage.from(bucket);
    try {
      const files = await listFiles(storage, command.target);
      for (let index = 0; index < files.length; index += 100) {
        const { error } = await storage.remove(files.slice(index, index + 100));
        if (error) throw new Error("remove");
      }
      if ((await listFiles(storage, command.target)).length) throw new Error("left");
    } catch { return fail(503, "incomplete"); }

    const { error: deleteError } = await admin.auth.admin.deleteUser(command.target);
    if (deleteError) return fail(503, "incomplete");
    return reply(200, { deleted: true });
  };
}
