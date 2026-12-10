import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { google } from 'googleapis';
import type { Connections } from '../../connections/connections.js';
export class DriveActions {
  constructor(private readonly connections: Connections) {}
  async execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> {
    const [, action] = node.type.split('.'),
      c = node.config,
      id = String(c.connectionId);
    {
      const auth = await this.connections.google(id, 'drive'),
        drive = google.drive({ version: 'v3', auth });
      const options = { retry: false, timeout: 30000, signal };
      if (action === 'search')
        return {
          items:
            ((
              await drive.files.list(
                {
                  q: input.query ? String(input.query) : 'trashed=false',
                  pageSize: 100,
                  fields: 'files(id,name,mimeType)',
                },
                options,
              )
            ).data.files as any) ?? [],
        };
      if (action === 'read') {
        const metadata = (
          await drive.files.get(
            { fileId: String(c.fileId), fields: 'id,name,mimeType,size' },
            options,
          )
        ).data;
        const allowed = ['text/plain', 'text/markdown', 'text/csv', 'application/json'];
        if (!allowed.includes(metadata.mimeType ?? '') || Number(metadata.size ?? 0) > 20_971_520)
          throw new Error('Choose a supported UTF-8 text, Markdown, JSON or CSV file under 20 MB.');
        const result = await drive.files.get(
          { fileId: String(c.fileId), alt: 'media' },
          { ...options, responseType: 'text' },
        );
        return {
          id: metadata.id!,
          name: metadata.name!,
          text: typeof result.data === 'string' ? result.data : JSON.stringify(result.data),
        };
      }
      const media = { mimeType: 'text/plain', body: String(input.text ?? '') };
      const response =
        action === 'create'
          ? await drive.files.create(
              {
                requestBody: { name: String(input.name), mimeType: 'text/plain' },
                media,
                fields: 'id,name',
              },
              options,
            )
          : await drive.files.update(
              { fileId: String(c.fileId), media, fields: 'id,name' },
              options,
            );
      return { id: response.data.id!, name: response.data.name ?? '' };
    }
    throw new Error('This app action is not supported.');
  }
}
