const statusLabels = {
  active: 'សកម្ម',
  draft: 'ព្រាង',
  pending: 'មិនទាន់បង់',
  overdue: 'ហួសកាលកំណត់',
  paid: 'បានបង់រួច',
  failed: 'បរាជ័យ',
  cancelled: 'បានបោះបង់',
  open: 'កំពុងរង់ចាំ',
  in_progress: 'កំពុងដោះស្រាយ',
  resolved: 'បានដោះស្រាយ',
  closed: 'បានបិទ'
};

export function escapeTelegramHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function formatTelegramDate(value) {
  if (value === null || value === undefined || value === '') {
    return 'មិនទាន់កំណត់';
  }

  const date = value instanceof Date
    ? value
    : new Date(
        /^\d{4}-\d{2}-\d{2}$/.test(String(value))
          ? `${value}T00:00:00.000Z`
          : value
      );
  if (Number.isNaN(date.getTime())) {
    return escapeTelegramHtml(value);
  }

  return new Intl.DateTimeFormat('km-KH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

export function formatTelegramDateTime(value) {
  if (value === null || value === undefined || value === '') {
    return 'មិនមានកំណត់';
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return escapeTelegramHtml(value);
  }
  return new Intl.DateTimeFormat('km-KH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
}

export function formatTelegramCurrency(amount, currency) {
  if (currency === 'USD') {
    return `USD $${(Number(amount) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }
  if (currency === 'KHR') {
    return `KHR ${Number(amount).toLocaleString('en-US')}៛`;
  }
  return 'រង់ចាំម្ចាស់ផ្ទះកំណត់ USD ឬ KHR';
}

export function formatTelegramLeaseCurrency(cents) {
  return `USD $${(Number(cents) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

export function formatTelegramStatus(status) {
  return Object.prototype.hasOwnProperty.call(statusLabels, status)
    ? statusLabels[status]
    : escapeTelegramHtml(status);
}
