/**
 * Workflow Module - Unified Interface
 *
 * This module provides a unified interface for workflow orchestration,
 * context management, and execution in the multi-agent system.
 *
 * @module lib/sandbox/workflow
 */

// Re-export all types
export type {
  // Core workflow types
  WorkflowType,
  WorkflowStatus,
  StepStatus,
  AgentMode,

  // Workflow and step interfaces
  Workflow,
  WorkflowStep,

  // Context and result interfaces
  AgentContext,
  AgentExecutionResult,
  ReviewFinding,
  ImplementationPlan,
  FileChange,
  ImplementationStep,

  // Configuration interfaces
  WorkflowConfig,
  WorkflowStepConfig,
  WorkflowExecutionOptions,
  WorkflowProgress,

  // Result interfaces
  WorkflowResult,

  // Agent mode configuration
  AgentModeConfig,
} from './types'

// Re-export constants
export { AGENT_MODE_CONFIGS } from './types'

// Re-export orchestrator functions
export {
  // Workflow creation and execution
  createWorkflow,
  executeWorkflow,

  // Execution strategies
  executeSequentialWorkflow,
  executeParallelWorkflow,
  executeOrchestratedWorkflow,

  // DAG utilities
  topologicalSort,

  // Result aggregation
  aggregateResults,

  // Progress tracking
  updateWorkflowProgress,
  getWorkflowProgress,
} from './orchestrator'

// Re-export context functions
export {
  // Context building
  buildInitialContext,
  buildContextFromResults,

  // Context merging and filtering
  mergeContext,
  extractRelevantContext,

  // Context sanitization and validation
  sanitizeContext,
  validateContext,
  formatContextForLog,
} from './context'

import { Sandbox } from '@vercel/sandbox'
import { TaskLogger } from '@/lib/utils/task-logger'
import type { Connector } from '@/lib/db/schema'
import type { WorkflowType, WorkflowResult, WorkflowConfig } from './types'
import {
  executeWorkflow as executeWorkflowInternal,
  executeSequentialWorkflow,
  executeParallelWorkflow,
  executeOrchestratedWorkflow,
} from './orchestrator'
import type { WorkflowStep } from './types'

/**
 * Execute workflow by type
 *
 * This is a unified function that routes to the appropriate execution
 * strategy based on the workflow type. It provides a single entry point
 * for workflow execution regardless of the execution pattern.
 *
 * @param workflowId - Workflow ID to execute
 * @param workflowType - Type of workflow (single, sequential, parallel, orchestrated)
 * @param sandbox - Sandbox instance for execution
 * @param logger - Task logger for progress tracking
 * @param apiKeys - Optional API keys for agent execution
 * @param mcpServers - Optional MCP servers for execution
 * @param onCancellationCheck - Optional callback to check for cancellation
 * @returns Workflow execution result
 *
 * @example
 * ```ts
 * // Execute a sequential workflow
 * const result = await executeWorkflowByType({
 *   workflowId: 'abc123',
 *   workflowType: 'sequential',
 *   sandbox,
 *   logger,
 * })
 *
 * if (result.status === 'completed') {
 *   console.log('Workflow completed successfully')
 * }
 * ```
 *
 * @example
 * ```ts
 * // Execute a parallel workflow with API keys
 * const result = await executeWorkflowByType({
 *   workflowId: 'xyz789',
 *   workflowType: 'parallel',
 *   sandbox,
 *   logger,
 *   apiKeys: {
 *     ANTHROPIC_API_KEY: 'sk-ant-...',
 *     OPENAI_API_KEY: 'sk-...',
 *   },
 * })
 * ```
 */
export async function executeWorkflowByType(options: {
  workflowId: string
  workflowType: WorkflowType
  sandbox: Sandbox
  logger: TaskLogger
  apiKeys?: {
    OPENAI_API_KEY?: string
    GEMINI_API_KEY?: string
    CURSOR_API_KEY?: string
    ANTHROPIC_API_KEY?: string
    AI_GATEWAY_API_KEY?: string
    ZAI_API_KEY?: string
  }
  mcpServers?: Connector[]
  onCancellationCheck?: () => Promise<boolean>
}): Promise<WorkflowResult> {
  const { workflowId, workflowType, sandbox, logger, apiKeys, mcpServers, onCancellationCheck } = options

  // Route to appropriate execution strategy
  switch (workflowType) {
    case 'sequential':
      // Sequential workflows use executeSequentialWorkflow
      // Note: This requires fetching steps first
      return await executeWorkflowInternal(workflowId, sandbox, logger, apiKeys, mcpServers, onCancellationCheck)

    case 'parallel':
      // Parallel workflows use executeParallelWorkflow
      return await executeWorkflowInternal(workflowId, sandbox, logger, apiKeys, mcpServers, onCancellationCheck)

    case 'orchestrated':
      // Orchestrated workflows use executeOrchestratedWorkflow
      return await executeWorkflowInternal(workflowId, sandbox, logger, apiKeys, mcpServers, onCancellationCheck)

    case 'single':
    default:
      // Single agent workflows use executeWorkflowInternal
      return await executeWorkflowInternal(workflowId, sandbox, logger, apiKeys, mcpServers, onCancellationCheck)
  }
}

/**
 * Create and execute a workflow in one step
 *
 * Convenience function that creates a workflow and immediately
 * executes it. Useful for quick one-off workflows.
 *
 * @param userId - User ID creating the workflow
 * @param name - Workflow name
 * @param description - Optional workflow description
 * @param config - Workflow configuration
 * @param sandbox - Sandbox instance for execution
 * @param logger - Task logger for progress tracking
 * @param apiKeys - Optional API keys for agent execution
 * @param mcpServers - Optional MCP servers for execution
 * @param onCancellationCheck - Optional callback to check for cancellation
 * @returns Workflow execution result
 *
 * @example
 * ```ts
 * // Create and execute a sequential workflow
 * const result = await createAndExecuteWorkflow({
 *   userId: 'user123',
 *   name: 'Feature Implementation',
 *   description: 'Implement user authentication',
 *   config: {
 *     type: 'sequential',
 *     steps: [
 *       {
 *         agentType: 'claude',
 *         agentMode: 'planner',
 *         instruction: 'Plan user authentication implementation',
 *       },
 *       {
 *         agentType: 'cursor',
 *         agentMode: 'coder',
 *         instruction: 'Implement the authentication system',
 *         dependsOn: ['step-1-id'],
 *       },
 *     ],
 *   },
 *   sandbox,
 *   logger,
 * })
 * ```
 */
export async function createAndExecuteWorkflow(options: {
  userId: string
  name: string
  description: string | null
  config: WorkflowConfig
  sandbox: Sandbox
  logger: TaskLogger
  apiKeys?: {
    OPENAI_API_KEY?: string
    GEMINI_API_KEY?: string
    CURSOR_API_KEY?: string
    ANTHROPIC_API_KEY?: string
    AI_GATEWAY_API_KEY?: string
    ZAI_API_KEY?: string
  }
  mcpServers?: Connector[]
  onCancellationCheck?: () => Promise<boolean>
}): Promise<WorkflowResult> {
  const { userId, name, description, config, sandbox, logger, apiKeys, mcpServers, onCancellationCheck } = options

  // Import createWorkflow function
  const { createWorkflow } = await import('./orchestrator')

  // Create the workflow
  const workflowId = await createWorkflow(userId, name, description, config)

  await logger.info(`Created workflow: ${workflowId}`)

  // Execute the workflow
  return await executeWorkflowByType({
    workflowId,
    workflowType: config.type,
    sandbox,
    logger,
    apiKeys,
    mcpServers,
    onCancellationCheck,
  })
}

/**
 * Workflow execution presets
 *
 * Pre-configured workflow configurations for common patterns.
 */
export const WORKFLOW_PRESETS = {
  /**
   * Standard development workflow: Plan → Code → Review
   */
  standardDevelopment: (plannerAgent: string, coderAgent: string, reviewerAgent: string): WorkflowConfig => ({
    type: 'sequential',
    steps: [
      {
        agentType: plannerAgent,
        agentMode: 'planner',
        instruction: 'Create a detailed implementation plan for the requested feature.',
        executionOrder: 0,
      },
      {
        agentType: coderAgent,
        agentMode: 'coder',
        instruction: 'Implement the feature according to the plan.',
        executionOrder: 1,
        dependsOn: [], // Will be set after step 1 is created
      },
      {
        agentType: reviewerAgent,
        agentMode: 'reviewer',
        instruction: 'Review the implementation for bugs, security issues, and best practices.',
        executionOrder: 2,
        dependsOn: [], // Will be set after step 2 is created
      },
    ],
  }),

  /**
   * Code comparison workflow: Multiple coders in parallel
   */
  codeComparison: (agents: Array<{ agentType: string; instruction: string }>): WorkflowConfig => ({
    type: 'parallel',
    steps: agents.map((agent, index) => ({
      agentType: agent.agentType,
      agentMode: 'coder',
      instruction: agent.instruction,
      executionOrder: index,
    })),
  }),

  /**
   * Documentation workflow: Code → Explain
   */
  documentation: (coderAgent: string, explainerAgent: string): WorkflowConfig => ({
    type: 'sequential',
    steps: [
      {
        agentType: coderAgent,
        agentMode: 'coder',
        instruction: 'Implement the requested feature.',
        executionOrder: 0,
      },
      {
        agentType: explainerAgent,
        agentMode: 'explainer',
        instruction: 'Explain the implementation in clear, understandable terms.',
        executionOrder: 1,
        dependsOn: [], // Will be set after step 1 is created
      },
    ],
  }),

  /**
   * Full development cycle: Plan → Code → Review → Explain
   */
  fullCycle: (
    plannerAgent: string,
    coderAgent: string,
    reviewerAgent: string,
    explainerAgent: string,
  ): WorkflowConfig => ({
    type: 'orchestrated',
    steps: [
      {
        agentType: plannerAgent,
        agentMode: 'planner',
        instruction: 'Create a detailed implementation plan.',
        executionOrder: 0,
      },
      {
        agentType: coderAgent,
        agentMode: 'coder',
        instruction: 'Implement the feature according to the plan.',
        executionOrder: 1,
        dependsOn: [], // Will be set after step 1 is created
      },
      {
        agentType: reviewerAgent,
        agentMode: 'reviewer',
        instruction: 'Review the implementation.',
        executionOrder: 2,
        dependsOn: [], // Will be set after step 2 is created
      },
      {
        agentType: explainerAgent,
        agentMode: 'explainer',
        instruction: 'Explain the implementation and review findings.',
        executionOrder: 3,
        dependsOn: [], // Will be set after step 3 is created
      },
    ],
  }),
}
