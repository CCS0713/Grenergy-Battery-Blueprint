import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Db = SupabaseClient<Database>;

export async function isAdmin(supabase: Db, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) {
    console.error("Role check failed", error);
    return false;
  }
  return data === true;
}

export async function assertAdmin(supabase: Db, userId: string): Promise<void> {
  if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: admin access required");
}

// Keeps free-text search from breaking out of the filter expression.
export function searchPattern(raw: string): string | null {
  const cleaned = raw.replace(/[,()%*\\"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return cleaned === "" ? null : `%${cleaned}%`;
}

export function slugKey(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  const suffix = crypto.randomUUID().slice(0, 6);
  return `custom_${slug || "question"}_${suffix}`;
}
