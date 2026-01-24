/**
 * Reviewer Agent Mode Implementation
 *
 * This module implements the reviewer agent mode, which performs code reviews
 * to identify bugs, security issues, performance problems, and best practice violations.
 */

import { generateText } from 'ai'
import { getUserApiKey } from '@/lib/api-keys/user-keys'
import { AGENT_MODE_CONFIGS, ReviewFinding, AgentContext } from '@/lib/sandbox/workflow/types'

/**
 * Options for executing reviewer mode
 */
export interface ReviewerModeOptions {
  /** Model to use for review (default: 'zai/glm-4.7') */
  model?: string
  /** Temperature for response generation (default: 0.5 for more deterministic reviews) */
  temperature?: number
  /** Previous context from other agent executions */
  context?: AgentContext
  /** Specific files to review (if not provided, reviews entire codebase) */
  filesToReview?: string[]
  /** Focus areas for the review (e.g., 'security', 'performance', 'all') */
  focusArea?: 'security' | 'performance' | 'quality' | 'best-practice' | 'all'
}

/**
 * Execute reviewer mode to perform code review
 *
 * @param codeContext - The code context to review (file contents or description)
 * @param options - Configuration options for the reviewer
 * @returns Array of review findings with issues and suggestions
 *
 * @example
 * ```ts
 * const findings = await executeReviewerMode('Review the authentication code')
 * findings.forEach(finding => {
 *   console.log(`${finding.severity}: ${finding.description}`)
 * })
 * ```
 */
export async function executeReviewerMode(
  codeContext: string,
  options: ReviewerModeOptions = {},
): Promise<ReviewFinding[]> {
  const { model = 'zai/glm-4.7', temperature = 0.5, context, filesToReview, focusArea = 'all' } = options

  // Get Z AI API key (user's key or system default)
  const apiKey = await getUserApiKey('zai')

  if (!apiKey) {
    throw new Error('ZAI_API_KEY is required. Set it in your environment or user profile.')
  }

  const modeConfig = AGENT_MODE_CONFIGS['reviewer']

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

  if (context?.codeChanges) {
    fullPrompt += `Code changes made by previous agents:\n${context.codeChanges}\n\n`
  }

  if (filesToReview && filesToReview.length > 0) {
    fullPrompt += `Files to review:\n${filesToReview.map((f) => `- ${f}`).join('\n')}\n\n`
  }

  fullPrompt += `Focus area: ${focusArea}\n\n`
  fullPrompt += `Code context:\n${codeContext}\n\n`
  fullPrompt += `Please provide a code review in JSON format with the following structure:
{
  "findings": [
    {
      "severity": "critical|high|medium|low|info",
      "category": "bug|security|performance|quality|best-practice",
      "location": "file.ts:line (optional)",
      "description": "Description of the finding",
      "suggestion": "Suggested fix or improvement (optional)"
    }
  ]
}

Ensure your response is valid JSON that can be parsed.
Prioritize findings by severity (critical, high, medium, low, info).`

  try {
    const result = await generateText({
      model,
      prompt: fullPrompt,
      temperature,
    })

    // Parse the JSON response
    const jsonMatch = result.text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      throw new Error('Failed to parse review findings from response')
    }

    const parsed = JSON.parse(jsonMatch[0])

    // Validate the findings structure
    if (!Array.isArray(parsed.findings)) {
      throw new Error('Invalid review findings structure')
    }

    // Validate each finding
    const validSeverities: ReviewFinding['severity'][] = ['critical', 'high', 'medium', 'low', 'info']
    const validCategories: ReviewFinding['category'][] = ['bug', 'security', 'performance', 'quality', 'best-practice']

    const findings: ReviewFinding[] = parsed.findings
      .filter((finding: unknown) => {
        const f = finding as ReviewFinding
        return (
          f &&
          typeof f === 'object' &&
          validSeverities.includes(f.severity) &&
          validCategories.includes(f.category) &&
          f.description
        )
      })
      .map((finding: unknown) => finding as ReviewFinding)

    return findings
  } catch (error) {
    console.error('Reviewer mode error:', error)
    throw new Error(`Failed to perform code review: ${error instanceof Error ? error.message : 'Unknown error'}`)
  }
}
