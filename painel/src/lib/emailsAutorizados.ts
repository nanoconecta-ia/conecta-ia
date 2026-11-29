/** Emails autorizados para acessar o Conecta.IA — validação de entrada inicial.
 * Expandir para múltiplos lojistas à medida que a plataforma cresce.
 */
export const EMAILS_AUTORIZADO_CONECTA = new Set([
  "mobispecas@gmail.com",
]);

export function emailAutorizado(email: string | undefined): boolean {
  if (!email) return false;
  if (import.meta.env.DEV) return true;
  return EMAILS_AUTORIZADO_CONECTA.has(email.toLowerCase());
}
