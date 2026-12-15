import { API_BASE_URL } from '../config.js';

export async function getHealth() {
  const response = await fetch(`${API_BASE_URL}/api/health`);

  if (!response.ok) {
    throw new Error(`Health request failed with status ${response.status}`);
  }

  const body = await response.json();
  if (!body.success || body.data?.status !== 'ok') {
    throw new Error('Invalid health response');
  }

  return body.data;
}
