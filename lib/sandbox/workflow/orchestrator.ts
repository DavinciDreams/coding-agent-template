/**
 * Workflow Orchestrator
 *
 * This module provides the core orchestration logic for multi-agent workflows,
 * supporting sequential, parallel, and DAG-based execution patterns.
 */

import { Sandbox } from '@vercel/sandbox'
import { TaskLogger } from '@/lib/utils/task-logger'
import { db } from '@/lib/db/client'
import { workflows, workflowSteps } from '@/lib/db/schema'
import { eq, and } from 'drizzle-orm'
import { generateId } from '@/lib/utils/id'
import type {
  WorkflowType,
  WorkflowStatus,
  StepStatus,
  WorkflowConfig,
  WorkflowStepConfig,
  WorkflowResult,
  WorkflowProgress,
  AgentExecutionResult,
  AgentContext,
  WorkflowStep,
  AgentMode,
} from './types'
import { executeAgentInSandbox, executeAgentModeInSandbox } from '@/lib/sandbox/agents'
import type { AgentType } from '@/lib/sandbox/agents'
import type { Connector } from '@/lib/db/schema'
import type { Workflow as WorkflowSchema, WorkflowStep as WorkflowStepSchema } from '@/lib/db/schema'

/**
 * Create a new workflow with steps
 *
 * @param userId - User ID creating the workflow
 * @param name - Workflow name
 * @param description - Optional workflow description
 * @param config - Workflow configuration including type and steps
 * @returns The created workflow ID
 */
export async function createWorkflow(
  userId: string,
  name: string,
  description: string | null,
  config: WorkflowConfig,
): Promise<string> {
  const workflowId = generateId(12)

  // Create workflow record
  await db.insert(workflows).values({
    id: workflowId,
    userId,
    name,
    description,
    type: config.type,
    status: 'pending',
  })

  // Create workflow steps
  for (const [index, stepConfig] of config.steps.entries()) {
    const stepId = generateId(12)
    await db.insert(workflowSteps).values({
      id: stepId,
      workflowId,
      agentType: stepConfig.agentType,
      agentMode: stepConfig.agentMode,
      instruction: stepConfig.instruction,
      executionOrder: stepConfig.executionOrder ?? index,
      dependencies: stepConfig.dependsOn ?? null,
      status: 'pending',
      contextData: null,
      result: null,
    })
  }

  return workflowId
}

/**
 * Execute a workflow with orchestration
 *
 * This is the main entry point for workflow execution. It routes to the
 * appropriate execution strategy based on the workflow type.
 *
 * @param workflowId - Workflow ID to execute
 * @param sandbox - Sandbox instance for execution
 * @param logger - Task logger for progress tracking
 * @param apiKeys - Optional API keys for agent execution
 * @param mcpServers - Optional MCP servers for execution
 * @param onCancellationCheck - Optional callback to check for cancellation
 * @returns Workflow execution result
 */
export async function executeWorkflow(
  workflowId: string,
  sandbox: Sandbox,
  logger: TaskLogger,
  apiKeys?: {
    OPENAI_API_KEY?: string
    GEMINI_API_KEY?: string
    CURSOR_API_KEY?: string
    ANTHROPIC_API_KEY?: string
    AI_GATEWAY_API_KEY?: string
    ZAI_API_KEY?: string
  },
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
): Promise<WorkflowResult> {
  const startTime = Date.now()

  // Fetch workflow and steps
  const workflow = (await db.query.workflows.findFirst({
    where: eq(workflows.id, workflowId),
  })) as WorkflowSchema | null

  if (!workflow) {
    return {
      status: 'failed',
      results: new Map(),
      error: 'Workflow not found',
    }
  }

  const steps = (await db.query.workflowSteps.findMany({
    where: eq(workflowSteps.workflowId, workflowId),
    orderBy: [workflowSteps.executionOrder],
  })) as WorkflowStepSchema[]

  await logger.info(`Starting workflow execution: ${workflow.type}`)

  // Update workflow status to running
  await db.update(workflows).set({ status: 'running' }).where(eq(workflows.id, workflowId))

  const results: Map<string, AgentExecutionResult> = new Map()

  try {
    let finalStatus: WorkflowStatus

    // Execute based on workflow type
    switch (workflow.type) {
      case 'sequential':
        finalStatus = await executeSequentialWorkflow(
          workflowId,
          steps,
          sandbox,
          logger,
          results,
          apiKeys,
          mcpServers,
          onCancellationCheck,
        )
        break

      case 'parallel':
        finalStatus = await executeParallelWorkflow(
          workflowId,
          steps,
          sandbox,
          logger,
          results,
          apiKeys,
          mcpServers,
          onCancellationCheck,
        )
        break

      case 'orchestrated':
        finalStatus = await executeOrchestratedWorkflow(
          workflowId,
          steps,
          sandbox,
          logger,
          results,
          apiKeys,
          mcpServers,
          onCancellationCheck,
        )
        break

      case 'single':
      default:
        finalStatus = await executeSingleWorkflow(
          workflowId,
          steps[0],
          sandbox,
          logger,
          results,
          apiKeys,
          mcpServers,
          onCancellationCheck,
        )
        break
    }

    // Update workflow status
    await db.update(workflows).set({ status: finalStatus }).where(eq(workflows.id, workflowId))

    const executionTime = Date.now() - startTime

    return {
      status: finalStatus,
      results,
      executionTime,
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    await logger.error(`Workflow execution failed: ${errorMessage}`)

    await db.update(workflows).set({ status: 'failed' }).where(eq(workflows.id, workflowId))

    return {
      status: 'failed',
      results,
      error: errorMessage,
      executionTime: Date.now() - startTime,
    }
  }
}

/**
 * Execute a single agent workflow
 *
 * @param workflowId - Workflow ID
 * @param step - The single step to execute
 * @param sandbox - Sandbox instance
 * @param logger - Task logger
 * @param results - Results map to populate
 * @param apiKeys - Optional API keys
 * @param mcpServers - Optional MCP servers
 * @param onCancellationCheck - Optional cancellation check
 * @returns Final workflow status
 */
async function executeSingleWorkflow(
  workflowId: string,
  step: WorkflowStep,
  sandbox: Sandbox,
  logger: TaskLogger,
  results: Map<string, AgentExecutionResult>,
  apiKeys?: Record<string, string | undefined>,
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
): Promise<WorkflowStatus> {
  await logger.info(`Executing single step: ${step.agentMode}`)

  const result = await executeWorkflowStep(step, sandbox, logger, {}, apiKeys, mcpServers, onCancellationCheck)

  results.set(step.id, result)

  // Update step status in database
  await db
    .update(workflowSteps)
    .set({
      status: result.success ? 'completed' : 'failed',
      result: result,
    })
    .where(eq(workflowSteps.id, step.id))

  // Update progress
  await updateWorkflowProgress(workflowId, 1, 1, step.id)

  return result.success ? 'completed' : 'failed'
}

/**
 * Execute a sequential workflow (Planner → Coder → Reviewer)
 *
 * Steps are executed one after another, with context passed from
 * previous steps to subsequent steps.
 *
 * @param workflowId - Workflow ID
 * @param steps - Steps to execute in order
 * @param sandbox - Sandbox instance
 * @param logger - Task logger
 * @param results - Results map to populate
 * @param apiKeys - Optional API keys
 * @param mcpServers - Optional MCP servers
 * @param onCancellationCheck - Optional cancellation check
 * @returns Final workflow status
 */
export async function executeSequentialWorkflow(
  workflowId: string,
  steps: WorkflowStep[],
  sandbox: Sandbox,
  logger: TaskLogger,
  results: Map<string, AgentExecutionResult>,
  apiKeys?: Record<string, string | undefined>,
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
): Promise<WorkflowStatus> {
  const totalSteps = steps.length
  let completedSteps = 0

  for (const step of steps) {
    await logger.info(`Executing step ${step.executionOrder}: ${step.agentMode}`)

    // Build context from previous results
    const context = buildContextFromResults(results, steps, step)

    const result = await executeWorkflowStep(step, sandbox, logger, context, apiKeys, mcpServers, onCancellationCheck)

    results.set(step.id, result)

    // Update step status in database
    await db
      .update(workflowSteps)
      .set({
        status: result.success ? 'completed' : 'failed',
        result: result,
      })
      .where(eq(workflowSteps.id, step.id))

    completedSteps++

    // Update progress
    await updateWorkflowProgress(workflowId, completedSteps, totalSteps, step.id)

    // Stop workflow if step failed
    if (!result.success) {
      await logger.error(`Step ${step.executionOrder} failed, stopping workflow`)
      return 'failed'
    }

    // Check for cancellation
    if (onCancellationCheck && (await onCancellationCheck())) {
      await logger.info('Workflow was cancelled')
      return 'cancelled'
    }
  }

  return 'completed'
}

/**
 * Execute a parallel workflow (multiple agents simultaneously)
 *
 * All steps are executed in parallel without dependencies.
 * Results are aggregated after all steps complete.
 *
 * @param workflowId - Workflow ID
 * @param steps - Steps to execute in parallel
 * @param sandbox - Sandbox instance
 * @param logger - Task logger
 * @param results - Results map to populate
 * @param apiKeys - Optional API keys
 * @param mcpServers - Optional MCP servers
 * @param onCancellationCheck - Optional cancellation check
 * @returns Final workflow status
 */
export async function executeParallelWorkflow(
  workflowId: string,
  steps: WorkflowStep[],
  sandbox: Sandbox,
  logger: TaskLogger,
  results: Map<string, AgentExecutionResult>,
  apiKeys?: Record<string, string | undefined>,
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
): Promise<WorkflowStatus> {
  const totalSteps = steps.length

  await logger.info(`Executing ${totalSteps} steps in parallel`)

  // Execute all steps in parallel
  const parallelResults = await Promise.all(
    steps.map((step) => executeWorkflowStep(step, sandbox, logger, {}, apiKeys, mcpServers, onCancellationCheck)),
  )

  // Store results and update database
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    const result = parallelResults[i]

    results.set(step.id, result)

    await db
      .update(workflowSteps)
      .set({
        status: result.success ? 'completed' : 'failed',
        result: result,
      })
      .where(eq(workflowSteps.id, step.id))
  }

  // Update progress
  await updateWorkflowProgress(workflowId, totalSteps, totalSteps)

  // Check if any step failed
  const hasFailures = parallelResults.some((r) => !r.success)

  return hasFailures ? 'failed' : 'completed'
}

/**
 * Execute an orchestrated workflow (DAG-based execution)
 *
 * Steps are executed based on their dependencies using topological sorting.
 * Steps only execute after their dependencies have completed.
 *
 * @param workflowId - Workflow ID
 * @param steps - Steps to execute
 * @param sandbox - Sandbox instance
 * @param logger - Task logger
 * @param results - Results map to populate
 * @param apiKeys - Optional API keys
 * @param mcpServers - Optional MCP servers
 * @param onCancellationCheck - Optional cancellation check
 * @returns Final workflow status
 */
export async function executeOrchestratedWorkflow(
  workflowId: string,
  steps: WorkflowStep[],
  sandbox: Sandbox,
  logger: TaskLogger,
  results: Map<string, AgentExecutionResult>,
  apiKeys?: Record<string, string | undefined>,
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
): Promise<WorkflowStatus> {
  await logger.info('Executing orchestrated workflow with DAG-based execution')

  // Topological sort steps based on dependencies
  const sortedSteps = topologicalSort(steps)

  const totalSteps = steps.length
  let completedSteps = 0

  for (const step of sortedSteps) {
    await logger.info(`Executing step: ${step.agentMode} (order: ${step.executionOrder})`)

    // Wait for dependencies to complete
    if (step.dependencies && step.dependencies.length > 0) {
      await logger.info(`Waiting for ${step.dependencies.length} dependencies`)
      await waitForDependencies(step.dependencies, results)
    }

    // Build context from dependency results
    const context = buildContextFromResults(results, steps, step)

    const result = await executeWorkflowStep(step, sandbox, logger, context, apiKeys, mcpServers, onCancellationCheck)

    results.set(step.id, result)

    // Update step status in database
    await db
      .update(workflowSteps)
      .set({
        status: result.success ? 'completed' : 'failed',
        result: result,
      })
      .where(eq(workflowSteps.id, step.id))

    completedSteps++

    // Update progress
    await updateWorkflowProgress(workflowId, completedSteps, totalSteps, step.id)

    // Stop workflow if step failed
    if (!result.success) {
      await logger.error(`Step ${step.executionOrder} failed, stopping workflow`)
      return 'failed'
    }

    // Check for cancellation
    if (onCancellationCheck && (await onCancellationCheck())) {
      await logger.info('Workflow was cancelled')
      return 'cancelled'
    }
  }

  return 'completed'
}

/**
 * Topological sort of workflow steps based on dependencies
 *
 * Returns steps in an order where all dependencies of a step come before it.
 *
 * @param steps - Steps to sort
 * @returns Sorted steps
 */
export function topologicalSort(steps: WorkflowStep[]): WorkflowStep[] {
  const visited = new Set<string>()
  const visiting = new Set<string>()
  const result: WorkflowStep[] = []
  const stepMap = new Map(steps.map((s) => [s.id, s]))

  function visit(stepId: string): void {
    if (visited.has(stepId)) {
      return
    }

    if (visiting.has(stepId)) {
      throw new Error(`Circular dependency detected involving step: ${stepId}`)
    }

    visiting.add(stepId)

    const step = stepMap.get(stepId)
    if (!step) {
      throw new Error(`Step not found: ${stepId}`)
    }

    // Visit dependencies first
    if (step.dependencies) {
      for (const depId of step.dependencies) {
        visit(depId)
      }
    }

    visiting.delete(stepId)
    visited.add(stepId)
    result.push(step)
  }

  // Visit all steps
  for (const step of steps) {
    visit(step.id)
  }

  return result
}

/**
 * Wait for dependencies to complete
 *
 * Polls the results map until all dependencies have results.
 *
 * @param dependencies - List of dependency step IDs
 * @param results - Results map to check
 */
async function waitForDependencies(dependencies: string[], results: Map<string, AgentExecutionResult>): Promise<void> {
  const maxWaitTime = 30000 // 30 seconds
  const startTime = Date.now()

  while (Date.now() - startTime < maxWaitTime) {
    const allCompleted = dependencies.every((depId) => results.has(depId))

    if (allCompleted) {
      return
    }

    // Wait 100ms before checking again
    await new Promise((resolve) => setTimeout(resolve, 100))
  }

  throw new Error(`Timeout waiting for dependencies: ${dependencies.join(', ')}`)
}

/**
 * Build agent context from previous results
 *
 * Creates an AgentContext object with relevant information from
 * previously executed steps.
 *
 * @param results - Results from previous steps
 * @param allSteps - All workflow steps
 * @param currentStep - The current step being executed
 * @returns Agent context for the current step
 */
function buildContextFromResults(
  results: Map<string, AgentExecutionResult>,
  allSteps: WorkflowStep[],
  currentStep: WorkflowStep,
): AgentContext {
  const context: AgentContext = {}

  // Add results from dependency steps
  if (currentStep.dependencies && currentStep.dependencies.length > 0) {
    context.previousResults = currentStep.dependencies
      .map((depId) => results.get(depId))
      .filter((r): r is AgentExecutionResult => r !== undefined)
  }

  // Extract specific context from previous results
  for (const [stepId, result] of results.entries()) {
    const step = allSteps.find((s) => s.id === stepId)
    if (!step) continue

    switch (step.agentMode) {
      case 'planner':
        if (result.output) {
          context.previousPlan = result.output
        }
        break

      case 'coder':
        if (result.output) {
          context.codeChanges = result.output
        }
        break

      case 'reviewer':
        if (result.output) {
          try {
            const findings = JSON.parse(result.output)
            if (Array.isArray(findings)) {
              context.reviewFindings = findings
            }
          } catch {
            // Output is not JSON, use as-is
          }
        }
        break

      case 'explainer':
        if (result.output) {
          context.explanation = result.output
        }
        break
    }
  }

  return context
}

/**
 * Execute a single workflow step
 *
 * Routes to the appropriate agent execution based on the agent mode.
 *
 * @param step - Workflow step to execute
 * @param sandbox - Sandbox instance
 * @param logger - Task logger
 * @param context - Agent context from previous steps
 * @param apiKeys - Optional API keys
 * @param mcpServers - Optional MCP servers
 * @param onCancellationCheck - Optional cancellation check
 * @returns Agent execution result
 */
async function executeWorkflowStep(
  step: WorkflowStep,
  sandbox: Sandbox,
  logger: TaskLogger,
  context: AgentContext,
  apiKeys?: Record<string, string | undefined>,
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
): Promise<AgentExecutionResult> {
  // Update step status to running
  await db.update(workflowSteps).set({ status: 'running' }).where(eq(workflowSteps.id, step.id))

  try {
    // Check for cancellation
    if (onCancellationCheck && (await onCancellationCheck())) {
      await logger.info('Step was cancelled')
      return {
        success: false,
        error: 'Step was cancelled',
        mode: step.agentMode,
      }
    }

    let result: AgentExecutionResult

    // Route based on agent mode
    if (step.agentMode === 'coder') {
      // Coder mode uses the sandbox-based agent execution
      result = await executeAgentInSandbox(
        sandbox,
        step.instruction,
        step.agentType as AgentType,
        logger,
        undefined, // selectedModel
        mcpServers,
        onCancellationCheck,
        apiKeys,
      )
    } else {
      // Other modes use the text-based agent mode execution
      result = await executeAgentModeInSandbox(step.agentMode, step.instruction, {
        context,
      })
    }

    return result
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    await logger.error(`Step execution failed: ${errorMessage}`)

    return {
      success: false,
      error: errorMessage,
      mode: step.agentMode,
    }
  }
}

/**
 * Aggregate results from multiple steps
 *
 * Combines results from parallel or sequential execution into a
 * unified result object.
 *
 * @param results - Map of step IDs to results
 * @returns Aggregated result object
 */
export function aggregateResults(results: Map<string, AgentExecutionResult>): {
  success: boolean
  outputs: Record<string, string | undefined>
  errors: string[]
  modes: AgentMode[]
} {
  const outputs: Record<string, string | undefined> = {}
  const errors: string[] = []
  const modes: AgentMode[] = []

  for (const [stepId, result] of results.entries()) {
    if (result.output) {
      outputs[stepId] = result.output
    }

    if (result.error) {
      errors.push(result.error)
    }

    if (result.mode) {
      modes.push(result.mode)
    }
  }

  return {
    success: errors.length === 0,
    outputs,
    errors,
    modes,
  }
}

/**
 * Update workflow progress in the database
 *
 * Updates the workflow's progress tracking information.
 *
 * @param workflowId - Workflow ID
 * @param completedSteps - Number of completed steps
 * @param totalSteps - Total number of steps
 * @param currentStepId - Optional current step ID
 */
export async function updateWorkflowProgress(
  workflowId: string,
  completedSteps: number,
  totalSteps: number,
  currentStepId?: string,
): Promise<void> {
  const progress = Math.round((completedSteps / totalSteps) * 100)

  // Update workflow's updatedAt timestamp
  await db
    .update(workflows)
    .set({
      updatedAt: new Date(),
    })
    .where(eq(workflows.id, workflowId))

  // Note: Progress tracking is primarily handled through the task system
  // This function updates the workflow metadata but actual progress
  // is tracked in the associated task records
}

/**
 * Get workflow progress
 *
 * Retrieves the current progress of a workflow.
 *
 * @param workflowId - Workflow ID
 * @returns Workflow progress information
 */
export async function getWorkflowProgress(workflowId: string): Promise<WorkflowProgress | null> {
  const workflow = await db.query.workflows.findFirst({
    where: eq(workflows.id, workflowId),
  })

  if (!workflow) {
    return null
  }

  const steps = (await db.query.workflowSteps.findMany({
    where: eq(workflowSteps.workflowId, workflowId),
  })) as WorkflowStepSchema[]

  const completedSteps = steps.filter((s) => s.status === 'completed').length
  const totalSteps = steps.length
  const progress = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0

  const currentStep = steps.find((s) => s.status === 'running')

  return {
    workflowId,
    status: workflow.status as WorkflowStatus,
    completedSteps,
    totalSteps,
    progress,
    currentStep: currentStep?.id,
  }
}
