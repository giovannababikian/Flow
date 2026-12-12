export async function readJsonSafe<T>(res: Response, fallbackContext = 'servidor'): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();

  if (!trimmed) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        `O backend do app não está ativo neste endereço (${res.status}). Use o link de desenvolvimento (ais-dev) ou publique o app em um servidor Node (npm start) para sincronizar o link .ics.`
      );
    }
    throw new Error(
      `Resposta vazia do ${fallbackContext} (${res.status}). Recarregue a página e tente novamente.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    if (!res.ok) {
      throw new Error(
        `Erro no ${fallbackContext} (${res.status}). Recarregue a página e tente novamente.`
      );
    }
    throw new Error(
      `Resposta inesperada do ${fallbackContext} (${res.status}). Recarregue a página e tente novamente.`
    );
  }
}
