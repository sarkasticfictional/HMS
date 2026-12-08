// Optional transactional email helper (disabled when SMTP is not configured)
export function isEmailConfigured() {
  return false;
}

export async function sendTransactionalEmailSafe() {
  return { sent: false, reason: 'Email delivery disabled' };
}
