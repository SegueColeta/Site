export async function apiRequest(baseUrl, token, path, method = 'GET', body) {
  const root = baseUrl.trim().replace(/\/$/, '');
  if (!root) throw new Error('Informe o endereço da API.');

  let response;
  try {
    response = await fetch(`${root}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Não foi possível conectar à API. Confira o endereço e se o servidor está ativo.');
  }

  let result;
  try {
    result = await response.json();
  } catch {
    result = null;
  }
  if (!response.ok) {
    throw new Error(result?.detail || `Falha na API (${response.status}).`);
  }
  return result;
}
