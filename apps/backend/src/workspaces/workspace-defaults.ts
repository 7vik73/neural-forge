export const defaultSettings = (timezone = 'UTC') => ({
  timezone,
  retentionDays: 30,
  retainAIDetails: false,
});
export const trashDeadline = () => new Date(Date.now() - 30 * 86400_000);
