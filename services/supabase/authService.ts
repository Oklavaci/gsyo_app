import { supabase } from './client';

export class AuthServiceError extends Error {}

export async function signUp(params: { email: string; password: string; fullName: string }) {
  const { data, error } = await supabase.auth.signUp({
    email: params.email,
    password: params.password,
    options: { data: { full_name: params.fullName } },
  });
  if (error) throw new AuthServiceError(error.message);
  return data;
}

export async function signIn(params: { email: string; password: string }) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: params.email, password: params.password });
  if (error) throw new AuthServiceError(error.message);
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw new AuthServiceError(error.message);
}
