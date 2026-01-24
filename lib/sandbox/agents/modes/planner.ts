/**
 * Planner Agent Mode Implementation
 *
 * This module implements the planner agent mode, which analyzes requirements
 * and creates detailed implementation plans with file structure changes and steps.
 */

import { generateText } from 'ai'
import { getUserApiKey } from '@/lib/api-keys/user-keys'
import { AGENT_MODE_CONFIGS, ImplementationPlan, AgentContext } from '@/lib/sandbox/workflow/types'

/**
 * Options for executing planner mode
 */
export interface PlannerModeOptions {
  /** Model to use for planning (default: 'zai/glm-4.7') */
  model?: string
  /** Temperature for response generation (default: 0.7) */
  temperature?: number
  /** Previous context from other agent executions */
  context?: AgentContext
}

/**
 * Execute planner mode to generate an implementation plan
 *
 * @param prompt - The user's prompt or requirement description
 * @param options - Configuration options for the planner
 * @returns Implementation plan with file changes and steps
 *
 * @example
 * ```ts
 * const plan = await executePlannerMode('Create a REST API for user management')
 * console.log(plan.architecture)
 * console.log(plan.fileStructure)
 * ```
 */
export async function executePlannerMode(
  prompt: string,
  options: PlannerModeOptions = {},
): Promise<ImplementationPlan> {
  const { model = 'zai/glm-4.7', temperature = 0.7, context } = options

  // Get Z AI API key (user's key or system default)
  const apiKey = await getUserApiKey('zai')

  if (!apiKey) {
    throw new Error('ZAI_API_KEY is required. Set it in your environment or user profile.')
  }

  const modeConfig = AGENT_MODE_CONFIGS['planner']

  // Build the prompt with context if available
  let fullPrompt = modeConfig.systemPrompt + '\n\n'

  if (context?.previousResults && context.previousResults.length > 0) {
    fullPrompt += 'Previous agent execution results:\n'
    for (const result of context.previousResults) {
      fullPrompt += `- Mode: ${result.mode}, Success: ${result.success}\n`
      if (result.output) {
        fullPrompt += `  Output: ${result.output.substring(0, 200)}...\n`
      }
    }
    fullPrompt += '\n'
  }

  if (context?.previousPlan) {
    fullPrompt += `Previous plan (for reference or modification):\n${context.previousPlan}\n\n`
  }

  fullPrompt += `Task: ${prompt}\n\n`
  fullPrompt += `Please provide a detailed implementation plan in JSON format with the following structure:
{
  "architecture": "High-level architecture overview",
  "fileStructure": [
    {
      "path": "path/to/file",
      "action": "create|modify|delete",
      "description": "Description of the change"
    }
  ],
  "steps": [
    {
      "order": 1,
      "description": "Description of what needs to be done",
      "files": ["file1.ts", "file2.ts"],
      "estimatedComplexity": "low|medium|high"
    }
  ],
  "dependencies": ["dependency1", "dependency2"],
  "risks": ["Risk 1", "Risk 2"]
}

Ensure your response is valid JSON that can be parsed.`

  try {
    const result = await generateText({
      model,
      prompt: fullPrompt,
      temperature,
    })

    // Parse the JSON response
    const jsonMatch = result.text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      throw new Error('Failed to parse implementation plan from response')
    }

    const plan: ImplementationPlan = JSON.parse(jsonMatch[0])

    // Validate the plan structure
    if (!plan.architecture || !Array.isArray(plan.fileStructure) || !Array.isArray(plan.steps)) {
      throw new Error('Invalid implementation plan structure')
    }

    return plan
  } catch (error) {
    console.error('Planner mode error:', error)
    throw new Error(
      `Failed to generate implementation plan: ${error instanceof Error ? error.message : 'Unknown error'}`,
    )
  }
}
