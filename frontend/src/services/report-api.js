import { API_BASE_URL } from '../config.js';
import { AuthApiError } from './auth-api.js';

async function reportRequest(path) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {},
    credentials: 'include'
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthApiError(
      body?.error?.code || 'REQUEST_FAILED',
      body?.error?.message || 'Report request failed',
      response.status
    );
  }
  return body?.data ?? null;
}

export async function getDashboard() {
  const data = await reportRequest('/api/dashboard');
  return data;
}

export async function getIncomeReport(startDate, endDate) {
  const params =
    new URLSearchParams({
      startDate,
      endDate
    });
  const data =
    await reportRequest(`/api/reports/income?${params}`);
  return data.report;
}

export async function getMonthlyIncome(months = 6) {
  const params = new URLSearchParams({ months: String(months) });
  const data = await reportRequest(
    `/api/reports/income/monthly?${params}`
  );
  return data.months;
}

export async function listNotifications() {
  const data =
    await reportRequest('/api/notifications');
  return data.notifications;
}
