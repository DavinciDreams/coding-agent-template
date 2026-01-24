/**
 * Workflow Context Management
 *
 * This module provides utilities for building, merging, and managing
 * context passed between agents in a workflow.
 */

import type { AgentContext, AgentExecutionResult, WorkflowStep } from './types'

/**
 * Build initial context for a workflow
 *
 * Creates the starting context for a workflow, typically from
 * user input and workflow metadata.
 *
 * @param prompt - Original user prompt
 * @param repository - Optional repository URL
 * @param branch - Optional branch name
 * @returns Initial agent context
 */
export function buildInitialContext(prompt: string, repository?: string, branch?: string): AgentContext {
  return {
    prompt,
    metadata: {
      repository,
      branch,
    },
  }
}

/**
 * Merge context from previous steps
 *
 * Combines multiple context objects into a single context,
 * prioritizing later contexts over earlier ones.
 *
 * @param contexts - Array of contexts to merge
 * @returns Merged agent context
 */
export function mergeContext(...contexts: (AgentContext | undefined)[]): AgentContext {
  const merged: AgentContext = {}

  for (const context of contexts) {
    if (!context) continue

    // Merge previous results
    if (context.previousResults) {
      if (!merged.previousResults) {
        merged.previousResults = []
      }
      merged.previousResults.push(...context.previousResults)
    }

    // Merge previous plan (latest wins)
    if (context.previousPlan !== undefined) {
      merged.previousPlan = context.previousPlan
    }

    // Merge code changes (latest wins)
    if (context.codeChanges !== undefined) {
      merged.codeChanges = context.codeChanges
    }

    // Merge review findings
    if (context.reviewFindings) {
      if (!merged.reviewFindings) {
        merged.reviewFindings = []
      }
      merged.reviewFindings.push(...context.reviewFindings)
    }

    // Merge explanation (latest wins)
    if (context.explanation !== undefined) {
      merged.explanation = context.explanation
    }

    // Merge metadata
    if (context.metadata) {
      if (!merged.metadata) {
        merged.metadata = {}
      }
      Object.assign(merged.metadata, context.metadata)
    }

    // Merge prompt (latest wins)
    if (context.prompt !== undefined) {
      merged.prompt = context.prompt
    }
  }

  return merged
}

/**
 * Sanitize context for security and privacy
 *
 * Removes sensitive information from context before passing to agents.
 * This includes API keys, tokens, and other sensitive data.
 *
 * @param context - Context to sanitize
 * @returns Sanitized agent context
 */
export function sanitizeContext(context: AgentContext): AgentContext {
  const sanitized: AgentContext = {}

  // Sanitize previous results
  if (context.previousResults) {
    sanitized.previousResults = context.previousResults.map((result) => sanitizeAgentResult(result))
  }

  // Sanitize previous plan
  if (context.previousPlan) {
    sanitized.previousPlan = sanitizeString(context.previousPlan)
  }

  // Sanitize code changes
  if (context.codeChanges) {
    sanitized.codeChanges = sanitizeString(context.codeChanges)
  }

  // Sanitize review findings (safe to pass through)
  if (context.reviewFindings) {
    sanitized.reviewFindings = context.reviewFindings
  }

  // Sanitize explanation
  if (context.explanation) {
    sanitized.explanation = sanitizeString(context.explanation)
  }

  // Sanitize metadata (remove sensitive fields)
  if (context.metadata) {
    sanitized.metadata = sanitizeMetadata(context.metadata)
  }

  // Sanitize prompt
  if (context.prompt) {
    sanitized.prompt = sanitizeString(context.prompt)
  }

  return sanitized
}

/**
 * Extract relevant context for the next step
 *
 * Filters context to include only information relevant to the
 * current step based on its agent mode and dependencies.
 *
 * @param fullContext - Full context from previous steps
 * @param currentStep - The current step being executed
 * @param allSteps - All workflow steps
 * @returns Context relevant to the current step
 */
export function extractRelevantContext(
  fullContext: AgentContext,
  currentStep: WorkflowStep,
  allSteps: WorkflowStep[],
): AgentContext {
  const relevant: AgentContext = {}

  // Always include the original prompt
  if (fullContext.prompt) {
    relevant.prompt = fullContext.prompt
  }

  // Include metadata if available
  if (fullContext.metadata) {
    relevant.metadata = fullContext.metadata
  }

  // Extract context based on current step's agent mode
  switch (currentStep.agentMode) {
    case 'planner':
      // Planner needs the original prompt and any previous plans
      if (fullContext.previousPlan) {
        relevant.previousPlan = fullContext.previousPlan
      }
      break

    case 'coder':
      // Coder needs the plan and previous results
      if (fullContext.previousPlan) {
        relevant.previousPlan = fullContext.previousPlan
      }
      if (fullContext.previousResults) {
        relevant.previousResults = fullContext.previousResults
      }
      break

    case 'reviewer':
      // Reviewer needs code changes and previous results
      if (fullContext.codeChanges) {
        relevant.codeChanges = fullContext.codeChanges
      }
      if (fullContext.previousResults) {
        relevant.previousResults = fullContext.previousResults
      }
      break

    case 'explainer':
      // Explainer needs code changes, review findings, and explanations
      if (fullContext.codeChanges) {
        relevant.codeChanges = fullContext.codeChanges
      }
      if (fullContext.reviewFindings) {
        relevant.reviewFindings = fullContext.reviewFindings
      }
      if (fullContext.explanation) {
        relevant.explanation = fullContext.explanation
      }
      break
  }

  // Extract context from specific dependencies
  if (currentStep.dependencies && currentStep.dependencies.length > 0) {
    const dependencyResults: AgentExecutionResult[] = []

    for (const depId of currentStep.dependencies) {
      const depStep = allSteps.find((s) => s.id === depId)
      if (depStep && fullContext.previousResults) {
        // Find results from this specific step
        const depResult = fullContext.previousResults.find((r) => r.mode === depStep.agentMode)
        if (depResult) {
          dependencyResults.push(depResult)
        }
      }
    }

    if (dependencyResults.length > 0) {
      relevant.previousResults = dependencyResults
    }
  }

  return relevant
}

/**
 * Build context from execution results
 *
 * Creates context from the results of executed workflow steps.
 *
 * @param results - Map of step IDs to execution results
 * @param steps - All workflow steps
 * @returns Agent context built from results
 */
export function buildContextFromResults(
  results: Map<string, AgentExecutionResult>,
  steps: WorkflowStep[],
): AgentContext {
  const context: AgentContext = {}

  for (const [stepId, result] of results.entries()) {
    const step = steps.find((s) => s.id === stepId)
    if (!step) continue

    // Initialize previous results array
    if (!context.previousResults) {
      context.previousResults = []
    }
    context.previousResults.push(result)

    // Extract mode-specific context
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
            // Output is not JSON, skip parsing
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
 * Sanitize an agent execution result
 *
 * Removes sensitive information from an execution result.
 *
 * @param result - Result to sanitize
 * @returns Sanitized result
 */
function sanitizeAgentResult(result: AgentExecutionResult): AgentExecutionResult {
  const sanitized: AgentExecutionResult = {
    success: result.success,
    mode: result.mode,
  }

  if (result.output) {
    sanitized.output = sanitizeString(result.output)
  }

  if (result.outputType) {
    sanitized.outputType = result.outputType
  }

  if (result.error) {
    sanitized.error = sanitizeString(result.error)
  }

  // Sanitize metadata
  if (result.metadata) {
    sanitized.metadata = sanitizeResultMetadata(result.metadata)
  }

  return sanitized
}

/**
 * Sanitize a string for sensitive information
 *
 * Removes common patterns of sensitive data from strings.
 *
 * @param str - String to sanitize
 * @returns Sanitized string
 */
function sanitizeString(str: string): string {
  let sanitized = str

  // Remove API keys (common patterns)
  sanitized = sanitized.replace(/(api[_-]?key|apikey|api[_-]?token)\s*[:=]\s*[^\s,}"]+/gi, '[REDACTED]')
  sanitized = sanitized.replace(/[A-Za-z0-9]{32,}/g, '[REDACTED]') // Long alphanumeric strings

  // Remove tokens
  sanitized = sanitized.replace(/(token|bearer)\s*[:=]\s*[^\s,}"]+/gi, '[REDACTED]')

  // Remove passwords
  sanitized = sanitized.replace(/password\s*[:=]\s*[^\s,}"]+/gi, '[REDACTED]')

  // Remove secrets
  sanitized = sanitized.replace(/secret\s*[:=]\s*[^\s,}"]+/gi, '[REDACTED]')

  return sanitized
}

/**
 * Sanitize metadata object
 *
 * Removes sensitive fields from metadata.
 *
 * @param metadata - Metadata to sanitize
 * @returns Sanitized metadata
 */
function sanitizeMetadata(metadata: NonNullable<AgentContext['metadata']>): NonNullable<AgentContext['metadata']> {
  const sanitized: NonNullable<AgentContext['metadata']> = {}

  // Safe fields
  if (metadata.repository) {
    sanitized.repository = metadata.repository
  }
  if (metadata.branch) {
    sanitized.branch = metadata.branch
  }
  if (metadata.filesModified) {
    sanitized.filesModified = metadata.filesModified
  }

  // Don't include any other potentially sensitive fields

  return sanitized
}

/**
 * Sanitize result metadata
 *
 * Removes sensitive information from result metadata.
 *
 * @param metadata - Result metadata to sanitize
 * @returns Sanitized metadata
 */
function sanitizeResultMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(metadata)) {
    // Skip known sensitive keys
    const sensitiveKeys = [
      'apiKey',
      'api_key',
      'token',
      'secret',
      'password',
      'credential',
      'auth',
      'authorization',
      'bearer',
    ]

    if (sensitiveKeys.some((sensitive) => key.toLowerCase().includes(sensitive))) {
      continue
    }

    // Sanitize string values
    if (typeof value === 'string') {
      sanitized[key] = sanitizeString(value)
    } else if (typeof value === 'object' && value !== null) {
      // Recursively sanitize nested objects
      sanitized[key] = sanitizeResultMetadata(value as Record<string, unknown>)
    } else {
      sanitized[key] = value
    }
  }

  return sanitized
}

/**
 * Validate context structure
 *
 * Ensures context object has valid structure and types.
 *
 * @param context - Context to validate
 * @returns True if context is valid
 */
export function validateContext(context: AgentContext): boolean {
  // Check that context is an object
  if (typeof context !== 'object' || context === null) {
    return false
  }

  // Validate previous results if present
  if (context.previousResults) {
    if (!Array.isArray(context.previousResults)) {
      return false
    }

    for (const result of context.previousResults) {
      if (typeof result !== 'object' || result === null) {
        return false
      }

      if (typeof result.success !== 'boolean') {
        return false
      }
    }
  }

  // Validate metadata if present
  if (context.metadata) {
    if (typeof context.metadata !== 'object' || context.metadata === null) {
      return false
    }
  }

  // All other fields are optional and can be any type

  return true
}

/**
 * Format context for display in logs
 *
 * Creates a human-readable summary of context for logging.
 *
 * @param context - Context to format
 * @returns Formatted context summary
 */
export function formatContextForLog(context: AgentContext): string {
  const parts: string[] = []

  if (context.previousResults) {
    parts.push(`Previous results: ${context.previousResults.length}`)
  }

  if (context.previousPlan) {
    parts.push('Has previous plan')
  }

  if (context.codeChanges) {
    parts.push('Has code changes')
  }

  if (context.reviewFindings) {
    parts.push(`Review findings: ${context.reviewFindings.length}`)
  }

  if (context.explanation) {
    parts.push('Has explanation')
  }

  if (context.metadata?.repository) {
    parts.push(`Repository: ${context.metadata.repository}`)
  }

  if (context.metadata?.branch) {
    parts.push(`Branch: ${context.metadata.branch}`)
  }

  return parts.length > 0 ? parts.join(', ') : 'Empty context'
}
