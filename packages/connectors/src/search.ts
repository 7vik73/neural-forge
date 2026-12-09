import type { NodeDefinition } from '@forge/contracts';

const aliases: Record<string, string> = {
  mail: 'email',
  mails: 'email',
  emails: 'email',
  inbox: 'email',
  recieve: 'receive',
  recieved: 'receive',
  summarise: 'summarize',
  summery: 'summary',
  short: 'summarize',
  shorten: 'summarize',
  digest: 'summary',
  notification: 'notify',
  open: 'read',
  get: 'read',
  message: 'email',
  arrived: 'arrives',
};
const stop = new Set([
  'when',
  'i',
  'a',
  'an',
  'the',
  'to',
  'my',
  'this',
  'it',
  'with',
  'on',
  'in',
  'of',
  'do',
  'please',
]);
export const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !stop.has(t))
    .map((t) => aliases[t] || t);
export function operationText(n: NodeDefinition) {
  const app = n.app || n.category;
  const extra =
    n.type === 'trigger.gmail' || n.type === 'trigger.outlook'
      ? 'when I get receive received arriving arrives new incoming email inbox'
      : n.type === 'outlook.read' || n.type === 'gmail.read'
        ? 'read open get message email mail'
      : n.type === 'ai.summarize'
        ? 'Give me a short version of a long paragraph. Summarize an email into a brief digest.'
        : n.type === 'ai.rewrite'
          ? 'Improve wording and rewrite text clearly.'
          : n.type === 'ai.classify'
            ? 'Sort text into categories and determine sentiment or priority.'
            : n.type === 'ai.extract'
              ? 'Extract specific facts and information from text.'
              : n.type === 'ai.generate'
                ? 'Write new text following a writing request.'
                : n.type === 'trigger.manual'
                  ? 'click Run button manually start'
                  : n.type === 'trigger.schedule'
                    ? 'daily weekly morning evening repeat time'
                    : '';
  return `${app} ${n.label}. ${n.description}. ${extra} ${(n.searchTerms || []).join(' ')}`;
}
export function searchCandidates(
  catalog: NodeDefinition[],
  query: string,
  kind: 'trigger' | 'action',
  app?: string,
) {
  const tokens = words(query),
    knownApps = new Set(catalog.map((n) => n.app));
  const explicit = tokens.filter((t) => knownApps.has(t));
  return catalog
    .filter(
      (n) =>
        (n.type.startsWith('trigger.') ? 'trigger' : 'action') === kind &&
        (!app || app === 'all' || n.app === app),
    )
    .filter((n) =>
      explicit.length
        ? explicit.includes(n.app!)
        : !tokens.includes('email') ||
          ['gmail', 'outlook'].includes(n.app!) ||
          (kind === 'action' && n.app === 'ai'),
    )
    .map((node) => {
      const terms = new Set(words(operationText(node)));
      const matched = tokens.filter((t) => terms.has(t)).length;
      return { node, score: tokens.length ? matched / tokens.length : 1 };
    });
}
