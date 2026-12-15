import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { removeAccountFiles } from "../account-delete/handler.ts";
import { createAccountAdminDeleteHandler } from "./handler.ts";

Deno.serve(createAccountAdminDeleteHandler(createClient, (name) => Deno.env.get(name), removeAccountFiles));
