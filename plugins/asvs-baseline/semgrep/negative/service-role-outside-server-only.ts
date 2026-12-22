// Negative cases: no baseline rule may report anything in this folder.
// semgrep --test cannot hold a target with only "ok" annotations, so CI scans this folder with --error.
import "server-only";
import { createClient } from "@supabase/supabase-js";

export const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
