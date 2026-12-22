import { createClient } from "@supabase/supabase-js";

// ruleid: service-role-outside-server-only
export const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// ok: service-role-outside-server-only
export const anon = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
