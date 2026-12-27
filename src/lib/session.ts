import { supabase } from "./supabase";

/** Shows the server which shop is signed in. Empty for visitors. */
export async function authHeader(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}
