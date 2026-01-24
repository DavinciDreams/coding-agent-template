/**
 * Agent Modes Module
 *
 * This module exports all specialized agent mode implementations and provides
 * a unified interface for executing agent modes with context passing.
 */

import {
  AgentMode,
  AgentContext,
  AgentExecutionResult,
  ImplementationPlan,
  ReviewFinding,
} from '@/lib/sandbox/workflow/types'
import { executePlannerMode, type PlannerModeOptions } from './planner'
import { executeReviewerMode, type ReviewerModeOptions } from './reviewer'
import { executeExplainerMode, type ExplainerModeOptions, type CodeExplanation } from './explainer'

// Export all mode functions and their types
export { executePlannerMode } from './planner'
export type { PlannerModeOptions } from './planner'
export { executeReviewerMode } from './reviewer'
export type { ReviewerModeOptions } from './reviewer'
export { executeExplainerMode } from './explainer'
export type { ExplainerModeOptions } from './explainer'

// Re-export result types for convenience
export type { ImplementationPlan, ReviewFinding } from '@/lib/sandbox/workflow/types'
export type { CodeExplanation } from './explainer'

/**
 * Options for executing any agent mode
 */
export interface ExecuteAgentModeOptions {
  /** Agent mode to execute */
  mode: AgentMode
  /** Input prompt or context for the agent */
  input: string
  /** Model to use (default: 'zai/glm-4.7') */
  model?: string
  /** Temperature for response generation */
  temperature?: number
  /** Previous context from other agent executions */
  context?: AgentContext
  /** Mode-specific options */
  modeOptions?: PlannerModeOptions | ReviewerModeOptions | ExplainerModeOptions
}

/**
 * Execute an agent mode with the specified options
 *
 * This is a unified function that routes to the appropriate agent mode
 * implementation based on the mode parameter. It handles context passing
 * between modes and returns a standardized AgentExecutionResult.
 *
 * @param options - Configuration options for executing the agent mode
 * @returns Agent execution result with output or error
 *
 * @example
 * ```ts
 * // Execute planner mode
 * const result = await executeAgentMode({
 *   mode: 'planner',
 *   input: 'Create a REST API for user management',
 *   model: 'zai/glm-4.7'
 * })
 *
 * if (result.success && result.output) {
 *   const plan = JSON.parse(result.output) as ImplementationPlan
 *   console.log(plan.architecture)
 * }
 * ```
 *
 * @example
 * ```ts
 * // Execute reviewer mode with context
 * const result = await executeAgentMode({
 *   mode: 'reviewer',
 *   input: 'Review the authentication code',
 *   context: {
 *     previousResults: [previousResult],
 *     codeChanges: 'Changes made to auth.ts'
 *   },
 *   modeOptions: {
 *     focusArea: 'security'
 *   }
 * })
 * ```
 *
 * @example
 * ```ts
 * // Execute explainer mode
 * const result = await executeAgentMode({
 *   mode: 'explainer',
 *   input: 'Explain the authentication flow',
 *   modeOptions: {
 *     audience: 'beginner',
 *     format: 'tutorial'
 *   }
 * })
 * ```
 */
export async function executeAgentMode(options: ExecuteAgentModeOptions): Promise<AgentExecutionResult> {
  const { mode, input, model, temperature, context, modeOptions } = options

  try {
    let output: string
    let outputType: string

    switch (mode) {
      case 'planner': {
        const plan = await executePlannerMode(input, {
          model,
          temperature,
          context,
          ...modeOptions,
        })
        output = JSON.stringify(plan, null, 2)
        outputType = 'implementation-plan'
        break
      }

      case 'reviewer': {
        const findings = await executeReviewerMode(input, {
          model,
          temperature,
          context,
          ...modeOptions,
        })
        output = JSON.stringify(findings, null, 2)
        outputType = 'review-report'
        break
      }

      case 'explainer': {
        const explanation = await executeExplainerMode(input, {
          model,
          temperature,
          context,
          ...modeOptions,
        })
        output = JSON.stringify(explanation, null, 2)
        outputType = 'explanation'
        break
      }

      case 'coder':
        // Coder mode is handled by the existing agent execution system
        return {
          success: false,
          error: 'Coder mode should be executed through executeAgentInSandbox',
          mode,
        }

      default:
        return {
          success: false,
          error: `Unknown agent mode: ${mode}`,
          mode,
        }
    }

    return {
      success: true,
      mode,
      outputType,
      output,
      metadata: {
        model,
        temperature,
      },
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return {
      success: false,
      error: errorMessage,
      mode,
    }
  }
}
