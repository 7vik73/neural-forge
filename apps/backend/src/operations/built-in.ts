import { Limits, type Json, type JsonObject, type WorkflowNode } from '@forge/contracts';
import { readPath } from '@forge/workflow';
import { parse as csvParse } from 'csv-parse/sync';
import { stringify as csvStringify } from 'csv-stringify/sync';
import { WorkspaceFiles } from '../files/workspace-files.js';
const asText = (value: Json | undefined) =>
  typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
export class BuiltInOperations {
  constructor(private readonly files: WorkspaceFiles) {}
  async execute(
    node: WorkflowNode,
    input: JsonObject,
    context: OperationContext,
  ): Promise<JsonObject> {
    const { config: options, type } = node;
    switch (type) {
      case 'logic.condition': {
        const value = input.value;
        const compare = input.compare;
        const operator = options.operator;
        const passed =
          operator === 'exists'
            ? value !== null && value !== '' && value !== undefined
            : operator === 'contains'
              ? asText(value).includes(asText(compare))
              : operator === 'greater'
                ? Number(value) > Number(compare)
                : asText(value) === asText(compare);
        return { _branch: passed ? 'true' : 'false', value: value ?? null };
      }
      case 'logic.split':
        return { data: Object.keys(input).length ? input : (context.predecessors[0] ?? {}) };
      case 'logic.join':
        return { items: context.predecessors };
      case 'data.map':
        return { data: input.data ?? input };
      case 'data.filter': {
        if (!Array.isArray(input.items)) throw new Error('Choose a list of items to filter.');
        return {
          items: input.items.filter(
            (item) => asText(readPath(item, String(options.field))) === asText(input.value),
          ),
        };
      }
      case 'data.json.parse':
        return { data: JSON.parse(asText(input.text)) };
      case 'data.json.create':
        return { text: JSON.stringify(input.data ?? null, null, 2) };
      case 'data.csv.parse': {
        const items = csvParse(asText(input.text), {
          columns: true,
          skip_empty_lines: true,
          max_record_size: 1_048_576,
        }) as JsonObject[];
        if (items.length > Limits.items)
          throw new Error('CSV has more than 1,000 rows. Split it into smaller files.');
        return { items };
      }
      case 'data.csv.create': {
        if (!Array.isArray(input.items)) throw new Error('Choose a list of rows.');
        return {
          text: csvStringify(
            input.items.map((i) => (typeof i === 'object' && i !== null ? i : { value: i })),
            { header: true },
          ),
        };
      }
      case 'data.text': {
        const text = asText(input.text);
        return {
          text:
            options.operation === 'upper'
              ? text.toUpperCase()
              : options.operation === 'lower'
                ? text.toLowerCase()
                : text.trim(),
        };
      }
      case 'data.date': {
        const date = new Date(asText(input.value));
        if (Number.isNaN(date.valueOf())) throw new Error('Choose a valid date.');
        return {
          text: new Intl.DateTimeFormat('en-GB', {
            timeZone: context.timezone,
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(date),
        };
      }
      case 'files.list':
        return { items: await this.files.list(asText(input.path)) };
      case 'files.read':
        return this.files.read(asText(input.path));
      case 'files.create':
        return this.files.write(asText(input.path), asText(input.text), true);
      case 'files.update':
        return this.files.write(asText(input.path), asText(input.text), false);
    }
    throw new Error('This operation is unavailable.');
  }
}

import type { OperationContext } from './context.js';
