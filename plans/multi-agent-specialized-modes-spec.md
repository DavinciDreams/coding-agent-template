# Multi-Agent System with Specialized Modes - Technical Specification

## Executive Summary

This specification defines a multi-agent system with specialized modes (Planner, Reviewer, Explainer) similar to Roo Code Cloud's agents, adapted for the VS Code extension-based coding agent platform. The system enables agent chaining, context passing, and result aggregation while maintaining compatibility with existing CLI-based agents.

---

## 1. Current Architecture Analysis

### 1.1 Existing Compare (Multi-Agent) Mode

**Current Implementation:**
- Location: [`components/task-form.tsx`](components/task-form.tsx:62)
- When `selectedAgent === 'multi-agent'`, users select multiple models
- Format: `agent:model` (e.g., `claude:claude-sonnet-4-5`)
- Creates independent tasks in [`components/home-page-content.tsx`](components/home-page-content.tsx:439-537)
- Each task runs in its own sandbox
- No coordination between tasks
- Results displayed in tasks list without comparison view

**Limitations:**
- No task grouping or parent-child relationships
- No agent chaining (sequential execution)
- No context passing between agents
- No specialized roles (all agents are "coders")

### 1.2 Current Task Schema

From [`lib/db/schema.ts`](lib/db/schema.ts:76-114):

```typescript
tasks table:
- id: string (primary key)
- userId: string (foreign key to users)
- prompt: text
- title: text
- repoUrl: text
- selectedAgent: text (claude, codex, copilot, cursor, gemini, opencode)
- selectedModel: text
- status: enum (pending, processing, completed, error, stopped)
- progress: integer (0-100)
- logs: jsonb (LogEntry[])
- branchName, sandboxId, agentSessionId, sandboxUrl, etc.
- NO: parentTaskId, workflowId, agentRole, contextData
```

### 1.3 Current Agent Execution

From [`lib/sandbox/agents/index.ts`](lib/sandbox/agents/index.ts:18-163):

```typescript
export async function executeAgentInSandbox(
  sandbox: Sandbox,
  instruction: string,
  agentType: AgentType,
  logger: TaskLogger,
  selectedModel?: string,
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
  apiKeys?: {...},
  isResumed?: boolean,
  sessionId?: string,
  taskId?: string,
  agentMessageId?: string,
): Promise<AgentExecutionResult>
```

**Key observations:**
- Single agent execution per call
- No workflow orchestration
- No result aggregation
- No context from previous agents

---

## 2. Specialized Agent Modes Design

### 2.1 Mode Definitions

```typescript
// lib/sandbox/modes/types.ts

export type AgentMode = 'coder' | 'planner' | 'reviewer' | 'explainer'
export type WorkflowType = 'single' | 'sequential' | 'parallel' | 'orchestrated'

export interface AgentModeConfig {
  mode: AgentMode
  systemPrompt: string
  capabilities: string[]
  inputFormat: string
  outputFormat: string
}

export const AGENT_MODE_CONFIGS: Record<AgentMode, AgentModeConfig> = {
  coder: {
    mode: 'coder',
    systemPrompt: 'You are an expert coding assistant. Write, modify, and debug code based on user requirements.',
    capabilities: ['write-code', 'edit-files', 'debug', 'run-commands'],
    inputFormat: 'user-prompt',
    outputFormat: 'code-changes',
  },
  planner: {
    mode: 'planner',
    systemPrompt: 'You are an expert software architect. Analyze requirements and create detailed implementation plans.',
    capabilities: ['analyze-requirements', 'design-architecture', 'break-down-tasks', 'estimate-complexity'],
    inputFormat: 'user-prompt',
    outputFormat: 'implementation-plan',
  },
  reviewer: {
    mode: 'reviewer',
    systemPrompt: 'You are an expert code reviewer. Analyze code for bugs, security issues, performance problems, and best practices.',
    capabilities: ['analyze-code', 'find-bugs', 'security-audit', 'performance-review', 'best-practices'],
    inputFormat: 'code-context',
    outputFormat: 'review-report',
  },
  explainer: {
    mode: 'explainer',
    systemPrompt: 'You are an expert technical writer. Explain code, architecture, and concepts in clear, understandable terms.',
    capabilities: ['explain-code', 'document-architecture', 'clarify-concepts', 'generate-docs'],
    inputFormat: 'code-context',
    outputFormat: 'explanation',
  },
}
```

### 2.2 Mode-Specific Agent Implementations

Each mode will have its own agent implementation in `lib/sandbox/agents/modes/`:

```
lib/sandbox/agents/modes/
├── index.ts              # Mode orchestration
├── planner.ts            # Planner agent
├── reviewer.ts           # Reviewer agent
├── explainer.ts          # Explainer agent
└── coder.ts             # Existing agents (wrapper)
```

#### 2.2.1 Planner Agent (`lib/sandbox/agents/modes/planner.ts`)

```typescript
export async function executePlannerInSandbox(
  sandbox: Sandbox,
  instruction: string,
  logger: TaskLogger,
  context?: AgentContext,
  selectedModel?: string,
): Promise<AgentExecutionResult> {
  // 1. Analyze repository structure
  await logger.info('Analyzing repository structure')
  
  // 2. Read relevant files
  await logger.info('Reading source files')
  
  // 3. Generate implementation plan
  const planPrompt = `
    As an expert software architect, analyze the following requirements:
    
    ${instruction}
    
    Provide a detailed implementation plan including:
    1. Architecture overview
    2. File structure changes
    3. Step-by-step implementation steps
    4. Dependencies needed
    5. Potential risks and considerations
    
    ${context?.previousPlan ? `\n\nPrevious plan context:\n${context.previousPlan}` : ''}
  `
  
  // 4. Execute with selected model
  const result = await executeAgentWithPrompt(sandbox, planPrompt, selectedModel, logger)
  
  return {
    ...result,
    mode: 'planner',
    outputType: 'implementation-plan',
  }
}
```

#### 2.2.2 Reviewer Agent (`lib/sandbox/agents/modes/reviewer.ts`)

```typescript
export async function executeReviewerInSandbox(
  sandbox: Sandbox,
  codeContext: string,
  logger: TaskLogger,
  context?: AgentContext,
  selectedModel?: string,
): Promise<AgentExecutionResult> {
  const reviewPrompt = `
    As an expert code reviewer, analyze the following code changes:
    
    ${codeContext}
    
    Provide a comprehensive review including:
    1. Bug identification
    2. Security vulnerabilities
    3. Performance issues
    4. Code quality concerns
    5. Best practices violations
    6. Suggestions for improvement
    
    Format as a structured report with severity levels.
  `
  
  const result = await executeAgentWithPrompt(sandbox, reviewPrompt, selectedModel, logger)
  
  return {
    ...result,
    mode: 'reviewer',
    outputType: 'review-report',
  }
}
```

#### 2.2.3 Explainer Agent (`lib/sandbox/agents/modes/explainer.ts`)

```typescript
export async function executeExplainerInSandbox(
  sandbox: Sandbox,
  codeContext: string,
  logger: TaskLogger,
  context?: AgentContext,
  selectedModel?: string,
): Promise<AgentExecutionResult> {
  const explainPrompt = `
    As an expert technical writer, explain the following code:
    
    ${codeContext}
    
    Provide:
    1. High-level overview
    2. Key components and their roles
    3. Data flow
    4. Important patterns used
    5. Potential areas of confusion
    
    Use clear language suitable for both beginners and experienced developers.
  `
  
  const result = await executeAgentWithPrompt(sandbox, explainPrompt, selectedModel, logger)
  
  return {
    ...result,
    mode: 'explainer',
    outputType: 'explanation',
  }
}
```

---

## 3. Agent Coordination Workflow

### 3.1 Workflow Types

```mermaid
graph TD
    A[User Request] --> B{Workflow Type}
    
    B -->|Single Agent| C[Execute Single Agent]
    B -->|Sequential| D[Planner → Coder → Reviewer]
    B -->|Parallel| E[Multiple Coders]
    B -->|Orchestrated| F[Custom Workflow]
    
    C --> G[Results]
    D --> G
    E --> H[Aggregate Results]
    F --> I[Execute Steps]
    I --> G
    H --> G
```

### 3.2 Database Schema Changes

```sql
-- Add to existing tasks table
ALTER TABLE tasks ADD COLUMN parent_task_id TEXT REFERENCES tasks(id);
ALTER TABLE tasks ADD COLUMN workflow_id TEXT;
ALTER TABLE tasks ADD COLUMN agent_mode TEXT DEFAULT 'coder';
ALTER TABLE tasks ADD COLUMN execution_order INTEGER;
ALTER TABLE tasks ADD COLUMN context_data JSONB;

-- New workflows table
CREATE TABLE workflows (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL,
  config JSONB NOT NULL,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  completed_at TIMESTAMP
);

-- New workflow_steps table
CREATE TABLE workflow_steps (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  agent_mode TEXT NOT NULL,
  agent_type TEXT NOT NULL,
  model TEXT,
  depends_on TEXT[] REFERENCES workflow_steps(id),
  status TEXT DEFAULT 'pending',
  result JSONB,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

### 3.3 Type Definitions

```typescript
// lib/db/schema.ts additions

export const workflows = pgTable('workflows', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  workflowType: text('workflow_type', {
    enum: ['single', 'sequential', 'parallel', 'orchestrated'],
  }).notNull(),
  config: jsonb('config').notNull(), // { steps: [...], mode: '...' }
  status: text('status', {
    enum: ['pending', 'running', 'completed', 'error', 'stopped'],
  }).default('pending'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
})

export const workflowSteps = pgTable('workflow_steps', {
  id: text('id').primaryKey(),
  workflowId: text('workflow_id')
    .notNull()
    .references(() => workflows.id, { onDelete: 'cascade' }),
  stepOrder: integer('step_order').notNull(),
  agentMode: text('agent_mode', {
    enum: ['coder', 'planner', 'reviewer', 'explainer'],
  }).notNull(),
  agentType: text('agent_type').notNull(), // claude, cursor, etc.
  model: text('model'),
  dependsOn: jsonb('depends_on').$type<string[]>(), // Step IDs this step depends on
  status: text('status', {
    enum: ['pending', 'running', 'completed', 'error', 'skipped'],
  }).default('pending'),
  result: jsonb('result'), // Store step result for context passing
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// Update tasks table
export const tasks = pgTable('tasks', {
  // ... existing fields ...
  parentTaskId: text('parent_task_id').references(() => tasks.id),
  workflowId: text('workflow_id').references(() => workflows.id),
  agentMode: text('agent_mode', {
    enum: ['coder', 'planner', 'reviewer', 'explainer'],
  }).default('coder'),
  executionOrder: integer('execution_order'),
  contextData: jsonb('context_data'),
})
```

### 3.4 Context Passing Structure

```typescript
// lib/sandbox/agents/types.ts additions

export interface AgentContext {
  previousResults?: AgentExecutionResult[]
  previousPlan?: string
  codeChanges?: string
  reviewFindings?: ReviewFinding[]
  explanation?: string
  metadata?: {
    repository?: string
    branch?: string
    filesModified?: string[]
  }
}

export interface ReviewFinding {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info'
  category: 'bug' | 'security' | 'performance' | 'quality' | 'best-practice'
  location?: string
  description: string
  suggestion?: string
}

export interface ImplementationPlan {
  architecture: string
  fileStructure: FileChange[]
  steps: ImplementationStep[]
  dependencies: string[]
  risks: string[]
}

export interface FileChange {
  path: string
  action: 'create' | 'modify' | 'delete'
  description: string
}

export interface ImplementationStep {
  order: number
  description: string
  files: string[]
  estimatedComplexity: 'low' | 'medium' | 'high'
}
```

### 3.5 Workflow Orchestration

```typescript
// lib/sandbox/workflow/orchestrator.ts

export class WorkflowOrchestrator {
  async executeWorkflow(
    workflowId: string,
    sandbox: Sandbox,
    logger: TaskLogger,
    apiKeys?: ApiKeys,
  ): Promise<WorkflowResult> {
    const workflow = await this.getWorkflow(workflowId)
    const steps = await this.getWorkflowSteps(workflowId)
    
    await logger.info(`Starting workflow: ${workflow.workflowType}`)
    
    const results: Map<string, AgentExecutionResult> = new Map()
    
    // Execute steps based on workflow type
    switch (workflow.workflowType) {
      case 'sequential':
        return await this.executeSequential(steps, sandbox, logger, results, apiKeys)
      case 'parallel':
        return await this.executeParallel(steps, sandbox, logger, results, apiKeys)
      case 'orchestrated':
        return await this.executeOrchestrated(steps, sandbox, logger, results, apiKeys)
      default:
        return await this.executeSingle(steps[0], sandbox, logger, results, apiKeys)
    }
  }
  
  private async executeSequential(
    steps: WorkflowStep[],
    sandbox: Sandbox,
    logger: TaskLogger,
    results: Map<string, AgentExecutionResult>,
    apiKeys?: ApiKeys,
  ): Promise<WorkflowResult> {
    for (const step of steps) {
      await logger.info(`Executing step ${step.stepOrder}: ${step.agentMode}`)
      
      // Build context from previous results
      const context = this.buildContext(results, step)
      
      const result = await this.executeStep(step, sandbox, logger, context, apiKeys)
      results.set(step.id, result)
      
      // Update step status
      await this.updateStepStatus(step.id, 'completed', result)
      
      if (!result.success) {
        await logger.error(`Step ${step.stepOrder} failed, stopping workflow`)
        return { status: 'error', results }
      }
    }
    
    return { status: 'completed', results }
  }
  
  private async executeParallel(
    steps: WorkflowStep[],
    sandbox: Sandbox,
    logger: TaskLogger,
    results: Map<string, AgentExecutionResult>,
    apiKeys?: ApiKeys,
  ): Promise<WorkflowResult> {
    // Create separate sandboxes for parallel execution
    const parallelResults = await Promise.all(
      steps.map(step => this.executeStep(step, sandbox, logger, {}, apiKeys))
    )
    
    steps.forEach((step, index) => {
      results.set(step.id, parallelResults[index])
      this.updateStepStatus(step.id, 'completed', parallelResults[index])
    })
    
    return { status: 'completed', results }
  }
  
  private async executeOrchestrated(
    steps: WorkflowStep[],
    sandbox: Sandbox,
    logger: TaskLogger,
    results: Map<string, AgentExecutionResult>,
    apiKeys?: ApiKeys,
  ): Promise<WorkflowResult> {
    // Topological sort based on dependencies
    const sortedSteps = this.topologicalSort(steps)
    
    for (const step of sortedSteps) {
      // Wait for dependencies
      await this.waitForDependencies(step.dependsOn, results)
      
      const context = this.buildContext(results, step)
      const result = await this.executeStep(step, sandbox, logger, context, apiKeys)
      results.set(step.id, result)
      await this.updateStepStatus(step.id, 'completed', result)
    }
    
    return { status: 'completed', results }
  }
  
  private buildContext(
    results: Map<string, AgentExecutionResult>,
    currentStep: WorkflowStep,
  ): AgentContext {
    const context: AgentContext = {}
    
    // Add results from dependency steps
    if (currentStep.dependsOn) {
      context.previousResults = currentStep.dependsOn
        .map(depId => results.get(depId))
        .filter(Boolean) as AgentExecutionResult[]
    }
    
    return context
  }
  
  private async executeStep(
    step: WorkflowStep,
    sandbox: Sandbox,
    logger: TaskLogger,
    context: AgentContext,
    apiKeys?: ApiKeys,
  ): Promise<AgentExecutionResult> {
    await this.updateStepStatus(step.id, 'running')
    
    switch (step.agentMode) {
      case 'planner':
        return await executePlannerInSandbox(
          sandbox,
          context.prompt || '',
          logger,
          context,
          step.model,
        )
      case 'reviewer':
        return await executeReviewerInSandbox(
          sandbox,
          context.codeChanges || '',
          logger,
          context,
          step.model,
        )
      case 'explainer':
        return await executeExplainerInSandbox(
          sandbox,
          context.codeChanges || '',
          logger,
          context,
          step.model,
        )
      default: // coder
        return await executeAgentInSandbox(
          sandbox,
          context.prompt || '',
          step.agentType as AgentType,
          logger,
          step.model,
          undefined,
          undefined,
          apiKeys,
        )
    }
  }
}
```

---

## 4. UI Design for Multi-Agent Modes

### 4.1 Task Form Updates

**File: [`components/task-form.tsx`](components/task-form.tsx)**

```typescript
// Add new agent modes to CODING_AGENTS
const CODING_AGENTS = [
  { value: 'multi-agent', label: 'Compare', icon: Users, isLogo: false },
  { value: 'divider', label: '', icon: () => null, isLogo: false, isDivider: true },
  // Specialized modes
  { value: 'planner', label: 'Planner', icon: Layout, isLogo: false },
  { value: 'reviewer', label: 'Reviewer', icon: ShieldCheck, isLogo: false },
  { value: 'explainer', label: 'Explainer', icon: BookOpen, isLogo: false },
  { value: 'divider', label: '', icon: () => null, isLogo: false, isDivider: true },
  // Existing agents
  { value: 'claude', label: 'Claude', icon: Claude, isLogo: true },
  // ... rest of agents
]

// Add workflow selection
const WORKFLOW_TYPES = [
  { value: 'single', label: 'Single Agent', description: 'Execute one agent' },
  { value: 'sequential', label: 'Sequential', description: 'Planner → Coder → Reviewer' },
  { value: 'parallel', label: 'Parallel', description: 'Multiple agents simultaneously' },
  { value: 'orchestrated', label: 'Custom', description: 'Define your own workflow' },
]
```

### 4.2 Workflow Builder Component

**New File: `components/workflow-builder.tsx`**

```typescript
export function WorkflowBuilder() {
  const [workflowType, setWorkflowType] = useState<WorkflowType>('sequential')
  const [steps, setSteps] = useState<WorkflowStep[]>([])
  
  return (
    <div className="space-y-4">
      {/* Workflow Type Selector */}
      <WorkflowTypeSelector value={workflowType} onChange={setWorkflowType} />
      
      {/* Visual Workflow Diagram */}
      <WorkflowDiagram type={workflowType} steps={steps} />
      
      {/* Step Configuration */}
      {workflowType === 'orchestrated' && (
        <StepConfigurator steps={steps} onChange={setSteps} />
      )}
      
      {/* Agent Selection per Step */}
      <StepAgentSelector steps={steps} onChange={setSteps} />
    </div>
  )
}
```

### 4.3 Workflow Progress Component

**New File: `components/workflow-progress.tsx`**

```typescript
export function WorkflowProgress({ workflowId }: { workflowId: string }) {
  const { workflow, steps } = useWorkflow(workflowId)
  
  return (
    <div className="space-y-4">
      {/* Overall Progress */}
      <div className="flex items-center gap-4">
        <CircularProgress value={workflow.progress} />
        <div>
          <h3 className="font-semibold">{workflow.status}</h3>
          <p className="text-sm text-muted-foreground">
            {steps.filter(s => s.status === 'completed').length} / {steps.length} steps
          </p>
        </div>
      </div>
      
      {/* Step-by-Step Progress */}
      <div className="space-y-2">
        {steps.map(step => (
          <StepCard key={step.id} step={step} />
        ))}
      </div>
      
      {/* Real-time Logs */}
      <WorkflowLogs workflowId={workflowId} />
    </div>
  )
}

function StepCard({ step }: { step: WorkflowStep }) {
  return (
    <Card className={cn(
      'transition-colors',
      step.status === 'running' && 'border-primary',
      step.status === 'completed' && 'border-green-500',
      step.status === 'error' && 'border-red-500',
    )}>
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <StepStatusIcon status={step.status} />
          <div className="flex-1">
            <h4 className="font-medium">{step.agentMode}</h4>
            <p className="text-sm text-muted-foreground">
              {step.agentType} / {step.model}
            </p>
          </div>
          {step.status === 'completed' && step.result && (
            <Button variant="outline" size="sm">
              View Result
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
```

### 4.4 Results Aggregation Component

**New File: `components/workflow-results.tsx`**

```typescript
export function WorkflowResults({ workflowId }: { workflowId: string }) {
  const { steps } = useWorkflow(workflowId)
  
  const plannerResult = steps.find(s => s.agentMode === 'planner')?.result
  const coderResults = steps.filter(s => s.agentMode === 'coder')
  const reviewerResult = steps.find(s => s.agentMode === 'reviewer')?.result
  const explainerResult = steps.find(s => s.agentMode === 'explainer')?.result
  
  return (
    <Tabs defaultValue="overview">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="plan">Plan</TabsTrigger>
        <TabsTrigger value="code">Code</TabsTrigger>
        <TabsTrigger value="review">Review</TabsTrigger>
        <TabsTrigger value="explain">Explain</TabsTrigger>
      </TabsList>
      
      <TabsContent value="overview">
        <WorkflowOverview 
          planner={plannerResult}
          coders={coderResults}
          reviewer={reviewerResult}
          explainer={explainerResult}
        />
      </TabsContent>
      
      <TabsContent value="plan">
        <PlanView plan={plannerResult} />
      </TabsContent>
      
      <TabsContent value="code">
        <CodeComparisonView results={coderResults} />
      </TabsContent>
      
      <TabsContent value="review">
        <ReviewView review={reviewerResult} />
      </TabsContent>
      
      <TabsContent value="explain">
        <ExplanationView explanation={explainerResult} />
      </TabsContent>
    </Tabs>
  )
}
```

### 4.5 Task Page Updates

**File: [`components/task-page-client.tsx`](components/task-page-client.tsx)**

```typescript
// Detect if task is part of a workflow
const isWorkflowTask = task?.workflowId

if (isWorkflowTask) {
  return (
    <WorkflowTaskPage 
      taskId={taskId}
      workflowId={task.workflowId!}
      user={user}
    />
  )
}
```

**New File: `components/workflow-task-page.tsx`**

```typescript
export function WorkflowTaskPage({ taskId, workflowId, user }: Props) {
  const { workflow } = useWorkflow(workflowId)
  const { task } = useTask(taskId)
  
  return (
    <div className="flex-1 bg-background relative flex flex-col h-full overflow-hidden">
      <SharedHeader leftActions={headerLeftActions} />
      
      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel: Workflow Progress */}
        <div className="w-80 border-r overflow-auto">
          <WorkflowProgress workflowId={workflowId} />
        </div>
        
        {/* Right Panel: Current Task Details */}
        <div className="flex-1 overflow-auto">
          {workflow.status === 'completed' ? (
            <WorkflowResults workflowId={workflowId} />
          ) : (
            <TaskDetails task={task} />
          )}
        </div>
      </div>
      
      {/* Bottom Panel: Logs */}
      <WorkflowLogsPanel workflowId={workflowId} />
    </div>
  )
}
```

---

## 5. API Routes

### 5.1 Workflow Creation

**New File: `app/api/workflows/route.ts`**

```typescript
export async function POST(request: NextRequest) {
  const session = await getServerSession()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  
  const body = await request.json()
  const workflowId = generateId(12)
  
  // Create workflow record
  const [workflow] = await db.insert(workflows).values({
    id: workflowId,
    userId: session.user.id,
    workflowType: body.workflowType,
    config: body.config,
    status: 'pending',
  }).returning()
  
  // Create workflow steps
  for (const [index, step] of body.config.steps.entries()) {
    await db.insert(workflowSteps).values({
      id: generateId(12),
      workflowId,
      stepOrder: index,
      agentMode: step.agentMode,
      agentType: step.agentType,
      model: step.model,
      dependsOn: step.dependsOn || [],
    })
  }
  
  // Start workflow execution asynchronously
  after(async () => {
    await executeWorkflow(workflowId, body.repoUrl, body.prompt, body.apiKeys)
  })
  
  return NextResponse.json({ workflow })
}
```

### 5.2 Workflow Status

**New File: `app/api/workflows/[workflowId]/route.ts`**

```typescript
export async function GET(
  request: NextRequest,
  { params }: RouteParams,
) {
  const { workflowId } = await params
  const session = await getServerSession()
  
  const workflow = await db.query.workflows.findFirst({
    where: eq(workflows.id, workflowId),
    with: {
      steps: {
        orderBy: [workflowSteps.stepOrder],
      },
    },
  })
  
  if (!workflow || workflow.userId !== session.user.id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  
  return NextResponse.json({ workflow })
}
```

### 5.3 Task Updates with Workflow Context

**Update: `app/api/tasks/route.ts`**

```typescript
// Add workflow support
const validatedData = insertTaskSchema.parse({
  ...body,
  id: taskId,
  userId: session.user.id,
  status: 'pending',
  progress: 0,
  logs: [],
  workflowId: body.workflowId, // NEW
  agentMode: body.agentMode || 'coder', // NEW
  executionOrder: body.executionOrder, // NEW
  contextData: body.contextData, // NEW
})
```

---

## 6. File Structure

```
lib/
├── db/
│   └── schema.ts                    # Updated with workflows, workflowSteps
├── sandbox/
│   ├── agents/
│   │   ├── index.ts                 # Updated with mode support
│   │   ├── claude.ts               # Existing
│   │   ├── cursor.ts               # Existing
│   │   └── modes/                  # NEW: Specialized modes
│   │       ├── index.ts             # Mode orchestration
│   │       ├── planner.ts           # Planner agent
│   │       ├── reviewer.ts          # Reviewer agent
│   │       └── explainer.ts         # Explainer agent
│   ├── workflow/                    # NEW: Workflow orchestration
│   │   ├── orchestrator.ts         # Main orchestrator
│   │   ├── context-builder.ts      # Context passing logic
│   │   └── result-aggregator.ts   # Result aggregation
│   └── types.ts                    # Updated with AgentMode, AgentContext

components/
├── task-form.tsx                   # Updated with workflow selector
├── workflow-builder.tsx             # NEW: Workflow configuration UI
├── workflow-progress.tsx             # NEW: Progress visualization
├── workflow-results.tsx              # NEW: Results display
├── workflow-task-page.tsx            # NEW: Task page for workflows
├── workflow-logs-panel.tsx          # NEW: Logs for workflows
├── step-configurator.tsx            # NEW: Step configuration
└── workflow-diagram.tsx             # NEW: Visual workflow diagram

app/
├── api/
│   ├── workflows/
│   │   ├── route.ts               # NEW: Create workflow
│   │   └── [workflowId]/
│   │       └── route.ts           # NEW: Get workflow status
│   └── tasks/
│       └── [taskId]/
│           └── route.ts            # Updated: Support workflow context
└── workflows/
    └── [workflowId]/
        └── page.tsx              # NEW: Workflow detail page
```

---

## 7. Implementation Plan

### Phase 1: Database & Types
1. Add `workflows` table to schema
2. Add `workflowSteps` table to schema
3. Update `tasks` table with workflow-related columns
4. Create TypeScript types for workflows and steps
5. Create `AgentContext`, `ReviewFinding`, `ImplementationPlan` types
6. Run database migration

### Phase 2: Core Agent Modes
1. Create `lib/sandbox/agents/modes/` directory
2. Implement `planner.ts` agent
3. Implement `reviewer.ts` agent
4. Implement `explainer.ts` agent
5. Create mode configuration and orchestration
6. Add mode support to existing agent execution

### Phase 3: Workflow Orchestration
1. Create `lib/sandbox/workflow/` directory
2. Implement `orchestrator.ts` with sequential execution
3. Implement parallel execution support
4. Implement orchestrated (DAG) execution
5. Create context builder for passing results between steps
6. Create result aggregator

### Phase 4: API Routes
1. Create `app/api/workflows/route.ts`
2. Create `app/api/workflows/[workflowId]/route.ts`
3. Update `app/api/tasks/route.ts` for workflow support
4. Add workflow execution endpoint

### Phase 5: UI Components
1. Update `task-form.tsx` with workflow selector
2. Create `workflow-builder.tsx` component
3. Create `workflow-progress.tsx` component
4. Create `workflow-results.tsx` component
5. Create `workflow-task-page.tsx` component
6. Create workflow diagram visualization

### Phase 6: Integration & Testing
1. Integrate workflow creation into home page
2. Update task page to detect workflow tasks
3. Add workflow navigation
4. Test sequential workflow (Planner → Coder → Reviewer)
5. Test parallel workflow (Multiple coders)
6. Test orchestrated workflow (Custom DAG)
7. Test context passing between agents
8. Test result aggregation

---

## 8. Example Workflows

### 8.1 Sequential Planning Workflow

```typescript
{
  workflowType: 'sequential',
  config: {
    steps: [
      {
        agentMode: 'planner',
        agentType: 'claude',
        model: 'claude-sonnet-4-5',
        dependsOn: [],
      },
      {
        agentMode: 'coder',
        agentType: 'cursor',
        model: 'auto',
        dependsOn: ['step-1-id'],
      },
      {
        agentMode: 'reviewer',
        agentType: 'claude',
        model: 'claude-opus-4-5',
        dependsOn: ['step-2-id'],
      },
    ]
  }
}
```

### 8.2 Parallel Comparison Workflow

```typescript
{
  workflowType: 'parallel',
  config: {
    steps: [
      {
        agentMode: 'coder',
        agentType: 'claude',
        model: 'claude-sonnet-4-5',
        dependsOn: [],
      },
      {
        agentMode: 'coder',
        agentType: 'cursor',
        model: 'auto',
        dependsOn: [],
      },
      {
        agentMode: 'coder',
        agentType: 'gemini',
        model: 'gemini-3-pro-preview',
        dependsOn: [],
      },
    ]
  }
}
```

### 8.3 Orchestrated Custom Workflow

```typescript
{
  workflowType: 'orchestrated',
  config: {
    steps: [
      {
        agentMode: 'planner',
        agentType: 'claude',
        model: 'claude-sonnet-4-5',
        dependsOn: [],
      },
      {
        agentMode: 'explainer',
        agentType: 'claude',
        model: 'claude-haiku-4-5',
        dependsOn: ['step-1-id'],
      },
      {
        agentMode: 'coder',
        agentType: 'cursor',
        model: 'auto',
        dependsOn: ['step-1-id'],
      },
      {
        agentMode: 'reviewer',
        agentType: 'claude',
        model: 'claude-opus-4-5',
        dependsOn: ['step-3-id'],
      },
    ]
  }
}
```

---

## 9. Security Considerations

1. **Context Sanitization**: All context passed between agents must be sanitized for sensitive data
2. **API Key Isolation**: Each agent execution should use appropriate API keys
3. **Sandbox Isolation**: Each step in a parallel workflow uses its own sandbox
4. **Rate Limiting**: Workflows count toward user rate limits
5. **Access Control**: Users can only access their own workflows

---

## 10. Performance Considerations

1. **Parallel Execution**: Use Promise.all for independent steps
2. **Sandbox Reuse**: Sequential workflows can reuse the same sandbox
3. **Result Caching**: Cache agent results for potential reuse
4. **Streaming**: Stream logs from all running steps
5. **Timeouts**: Each step has its own timeout, workflow has overall timeout

---

## 11. Backward Compatibility

1. **Existing Tasks**: Tasks without `workflowId` continue to work as single-agent tasks
2. **Compare Mode**: Existing "Compare" mode remains functional, creates parallel tasks
3. **Agent Selection**: Single agent selection unchanged
4. **API Routes**: Existing task API routes remain functional

---

## 12. Future Enhancements

1. **Workflow Templates**: Pre-built workflows for common patterns
2. **Workflow Sharing**: Allow users to share workflow configurations
3. **Agent Marketplace**: Add community-contributed agent modes
4. **Conditional Workflows**: Steps that execute based on previous results
5. **Retry Logic**: Automatic retry for failed steps with different models
6. **Cost Estimation**: Estimate API costs before workflow execution
7. **Workflow Analytics**: Track workflow success rates and performance
