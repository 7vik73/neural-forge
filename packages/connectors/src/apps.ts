import { catalog } from './catalog.js';
export const apps = [
  ['gmail', 'Gmail', 'google', 'google'],
  ['drive', 'Google Drive', 'google', 'drive'],
  ['calendar', 'Google Calendar', 'google', 'calendar'],
  ['telegram', 'Telegram', 'telegram', 'telegram'],
  ['slack', 'Slack', 'slack', 'slack'],
  ['discord', 'Discord', 'discord', 'discord'],
  ['outlook', 'Microsoft Outlook', 'microsoft', 'outlook'],
  ['gemini', 'Google Gemini', 'gemini', 'ai'],
].map(([id, name, connectionKind, category]) => ({
  id: id!,
  name: name!,
  connectionKind: connectionKind!,
  category: category!,
  actions: catalog
    .filter((n) => n.type.startsWith(`${id}.`) || (id === 'gemini' && n.type.startsWith('ai.')))
    .map((n) => ({ type: n.type, label: n.label, effect: n.effect })),
  authorization: ['google', 'microsoft'].includes(connectionKind!) ? 'oauth' : 'credentials',
  verification: 'Contract tested; live account verification required',
}));
