/** Extrai o usuário do Basic Auth para auditoria. */
export function authUser(req: Request): string | null {
  const header = req.headers.get("authorization") ?? "";

  if (!header.startsWith("Basic ")) return null;

  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const [user] = decoded.split(":");
    return user || null;
  } catch {
    return null;
  }
}
