import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  type PerformanceSearchInput,
  performanceSearchInput,
  performanceSearchOutput,
  searchKopis,
} from './performance-search';

const toolName = 'search_performances';
const timeout = 5_000;

@Injectable()
export class PerformanceMcpService {
  constructor(private readonly config: ConfigService) {}

  get enabled() {
    return Boolean(this.config.get<string>('KOPIS_API_KEY')?.trim());
  }

  async search(input: PerformanceSearchInput) {
    const key = this.config.get<string>('KOPIS_API_KEY')?.trim();
    if (!key) throw new Error('KOPIS is disabled');

    const server = new McpServer({
      name: 'curtaincall-performances',
      version: '1.0.0',
    });
    server.registerTool(
      toolName,
      {
        description:
          'Search Korean musical performances by period, region, and title.',
        inputSchema: performanceSearchInput,
        outputSchema: performanceSearchOutput,
        annotations: { readOnlyHint: true },
      },
      async (args, { signal }) => {
        const result = await searchKopis(
          key,
          args,
          AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
        );
        return { content: [], structuredContent: result };
      },
    );

    const client = new Client({ name: 'curtaincall-agent', version: '1.0.0' });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport, { timeout });
      const result = await client.callTool(
        { name: toolName, arguments: input },
        undefined,
        { timeout },
      );
      if (result.isError) throw new Error('KOPIS tool failed');
      return performanceSearchOutput.parse(result.structuredContent);
    } finally {
      await Promise.allSettled([client.close(), server.close()]);
    }
  }
}
