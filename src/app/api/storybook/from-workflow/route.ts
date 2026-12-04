import { NextRequest, NextResponse } from 'next/server';
import { n8nIntegrationService } from '@/services/n8n-integration';
import { agentOrchestrator, WorkflowToStorybookRequest } from '@/lib/agents/agent-orchestrator';
import type { N8NWorkflow } from '@/lib/agents/n8n-workflow-analyzer';

// Runs the whole workflow -> storybook pipeline on the server, where OPENAI_API_KEY
// stays secret. The browser page only sends the workflow and options.
export const runtime = 'nodejs';

const MAX_WORKFLOW_BYTES = 2 * 1024 * 1024;

type Body = {
  source: 'file' | 'url' | 'github';
  content?: string;
  url?: string;
  options: WorkflowToStorybookRequest['options'];
  user?: WorkflowToStorybookRequest['user'];
};

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    let workflow: N8NWorkflow;
    if (body.source === 'file') {
      if (typeof body.content !== 'string' || !body.content) {
        return NextResponse.json({ error: 'Missing workflow file content' }, { status: 400 });
      }
      if (body.content.length > MAX_WORKFLOW_BYTES) {
        return NextResponse.json({ error: 'Workflow file is larger than 2 MB' }, { status: 413 });
      }
      workflow = await n8nIntegrationService.processWorkflowFile(body.content);
    } else if ((body.source === 'url' || body.source === 'github') && typeof body.url === 'string') {
      const parsed = new URL(body.url);
      if (parsed.protocol !== 'https:') {
        return NextResponse.json({ error: 'Only https URLs are supported' }, { status: 400 });
      }
      workflow = await n8nIntegrationService.importWorkflow(body.source, body.url);
    } else {
      return NextResponse.json({ error: 'No workflow source provided' }, { status: 400 });
    }

    const storybook = await agentOrchestrator.createInteractiveStorybook({
      workflow,
      options: body.options,
      user: body.user,
    });
    return NextResponse.json({ storybook });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Storybook generation failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
