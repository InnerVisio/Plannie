#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { connectFirestore } from './firebase.js';
import { createPlannie } from './plannie.js';
import { createServer } from './server.js';

function resolveTimeZone(value: string | undefined): string {
  const tz = value || 'Europe/Prague';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    throw new Error(`PLANNIE_TIMEZONE "${tz}" není platná časová zóna (např. Europe/Prague).`);
  }
  return tz;
}

async function main() {
  const db = connectFirestore();
  const plannie = createPlannie(db, {
    timeZone: resolveTimeZone(process.env.PLANNIE_TIMEZONE),
    appUrl: process.env.PLANNIE_APP_URL || undefined,
  });
  const server = createServer(plannie);
  await server.connect(new StdioServerTransport());
  // stdout belongs to the MCP protocol — log only to stderr.
  console.error('[plannie-mcp] připraveno');
}

main().catch((e) => {
  console.error(`[plannie-mcp] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
