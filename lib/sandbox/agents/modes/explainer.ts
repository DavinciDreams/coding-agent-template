/**
 * Explainer Agent Mode Implementation
 *
 * This module implements the explainer agent mode, which explains code,
 * architecture, and concepts in clear, understandable terms.
 */

import { generateText } from 'ai'
import { getUserApiKey } from '@/lib/api-keys/user-keys'
import { AGENT_MODE_CONFIGS, AgentContext } from '@/lib/sandbox/workflow/types'

/**
 * Options for executing explainer mode
 */
export interface ExplainerModeOptions {
  /** Model to use for explanation (default: 'zai/glm-4.7') */
  model?: string
  /** Temperature for response generation (default: 0.6 for balanced creativity) */
  temperature?: number
  /** Previous context from other agent executions */
  context?: AgentContext
  /** Target audience for the explanation (e.g., 'beginner', 'intermediate', 'expert') */
  audience?: 'beginner' | 'intermediate' | 'expert'
  /** Format of the explanation (e.g., 'detailed', 'concise', 'tutorial') */
  format?: 'detailed' | 'concise' | 'tutorial'
  /** Specific aspects to focus on (e.g., 'architecture', 'algorithms', 'design-patterns') */
  focus?: string[]
}

/**
 * Code explanation result
 */
export interface CodeExplanation {
  /** Summary of what the code does */
  summary: string
  /** Detailed explanation of key components */
  components: Array<{
    /** Name of the component */
    name: string
    /** Description of what it does */
    description: string
    /** How it relates to other components */
    relationships?: string[]
  }>
  /** Code examples (if applicable) */
  examples?: Array<{
    /** Description of the example */
    description: string
    /** The example code */
    code: string
  }>
  /** Key concepts or patterns used */
  concepts: string[]
  /** Potential improvements or considerations */
  considerations?: string[]
}

/**
 * Execute explainer mode to explain code or concepts
 *
 * @param codeContext - The code context or concept to explain
 * @param options - Configuration options for the explainer
 * @returns Structured explanation with code analysis
 *
 * @example
 * ```ts
 * const explanation = await executeExplainerMode('Explain the authentication flow')
 * console.log(explanation.summary)
 * console.log(explanation.components)
 * ```
 */
export async function executeExplainerMode(
  codeContext: string,
  options: ExplainerModeOptions = {},
): Promise<CodeExplanation> {
  const {
    model = 'zai/glm-4.7',
    temperature = 0.6,
    context,
    audience = 'intermediate',
    format = 'detailed',
    focus,
  } = options

  // Get Z AI API key (user's key or system default)
  const apiKey = await getUserApiKey('zai')

  if (!apiKey) {
    throw new Error('ZAI_API_KEY is required. Set it in your environment or user profile.')
  }

  const modeConfig = AGENT_MODE_CONFIGS['explainer']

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

  if (context?.explanation) {
    fullPrompt += `Previous explanation (for reference or expansion):\n${context.explanation}\n\n`
  }

  fullPrompt += `Target audience: ${audience}\n`
  fullPrompt += `Explanation format: ${format}\n`

  if (focus && focus.length > 0) {
    fullPrompt += `Focus areas: ${focus.join(', ')}\n`
  }

  fullPrompt += `\nCode context or concept to explain:\n${codeContext}\n\n`
  fullPrompt += `Please provide a structured explanation in JSON format with the following structure:
{
  "summary": "Brief summary of what the code/concept does",
  "components": [
    {
      "name": "Component name",
      "description": "Description of what it does",
      "relationships": ["Related component 1", "Related component 2"]
    }
  ],
  "examples": [
    {
      "description": "Description of the example",
      "code": "Example code"
    }
  ],
  "concepts": ["Concept 1", "Concept 2"],
  "considerations": ["Consideration 1", "Consideration 2"]
}

Ensure your response is valid JSON that can be parsed.
The explanation should be clear, accurate, and appropriate for the ${audience} audience.`

  try {
    const result = await generateText({
      model,
      prompt: fullPrompt,
      temperature,
    })

    // Parse the JSON response
    const jsonMatch = result.text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      throw new Error('Failed to parse code explanation from response')
    }

    const explanation: CodeExplanation = JSON.parse(jsonMatch[0])

    // Validate the explanation structure
    if (!explanation.summary || !Array.isArray(explanation.components) || !Array.isArray(explanation.concepts)) {
      throw new Error('Invalid code explanation structure')
    }

    return explanation
  } catch (error) {
    console.error('Explainer mode error:', error)
    throw new Error(`Failed to generate code explanation: ${error instanceof Error ? error.message : 'Unknown error'}`)
  }
}
