import { generateText } from 'ai'
import { getUserApiKey } from '@/lib/api-keys/user-keys'

/**
 * Z AI provider configuration for Vercel AI SDK
 *
 * This module provides utilities for using Z AI through the Vercel AI Gateway.
 * Z AI models are accessed using the model string pattern: 'zai/<model-name>'
 *
 * Available Z AI models (GLM family):
 * - 'zai/glm-4.7' - SOTA Performance, Enhanced General Capabilities, Optimized Agentic Coding (200K context)
 * - 'zai/glm-4.7-flash' - Free, Lightweight High Performance (200K context)
 * - 'zai/glm-4.6' - High Performance, Strong Coding, More Versatile (200K context)
 * - 'zai/glm-4.6v' - Native Function Call Support, Thinking Mode Switch Support (128K context)
 * - 'zai/glm-4.6v-flash' - Free, Native Function Call Support (128K context)
 * - 'zai/glm-4.5' - Better Performance, Strong Reasoning, More Versatile (128K context)
 * - 'zai/glm-4.5-flash' - Free, Lightweight Strong Reasoning (128K context)
 * - 'zai/glm-4.5-air' - Cost-Effective, Lightweight, High Performance (128K context)
 * - 'zai/glm-4.5v' - Multimodal, Flexible Reasoning (64K context)
 */

export interface ZAIModelOptions {
  /**
   * The Z AI model to use
   * @default 'zai/glm-4.7'
   */
  model?: string
  /**
   * Temperature for response generation (0-1)
   * Lower values make responses more deterministic
   * @default 0.7
   */
  temperature?: number
}

/**
 * Generate text using Z AI through Vercel AI Gateway
 *
 * @param prompt - The prompt to send to Z AI
 * @param options - Configuration options for the model
 * @returns The generated text response
 *
 * @example
 * ```ts
 * const result = await generateWithZAI('Explain quantum computing')
 * console.log(result.text)
 * ```
 *
 * @example
 * ```ts
 * const result = await generateWithZAI('Summarize this text', {
 *   model: 'zai/glm-4.7',
 *   temperature: 0.3
 * })
 * console.log(result.text)
 * ```
 */
export async function generateWithZAI(prompt: string, options: ZAIModelOptions = {}): Promise<{ text: string }> {
  const { model = 'zai/glm-4.7', temperature = 0.7 } = options

  // Get Z AI API key (user's key or system default)
  const apiKey = await getUserApiKey('zai')

  if (!apiKey) {
    throw new Error('ZAI_API_KEY is required. Set it in your environment or user profile.')
  }

  try {
    const result = await generateText({
      model,
      prompt,
      temperature,
    })

    return {
      text: result.text,
    }
  } catch (error) {
    console.error('Z AI generation error:', error)
    throw new Error(`Failed to generate text with Z AI: ${error instanceof Error ? error.message : 'Unknown error'}`)
  }
}

/**
 * Available Z AI models
 */
export const ZAI_MODELS = {
  /** Free, Lightweight Strong Reasoning (128K context) */
  FLASH: 'zai/glm-4.5-flash',
  /** SOTA Performance, Enhanced General Capabilities, Optimized Agentic Coding (200K context) */
  GLM_4_7: 'zai/glm-4.7',
  /** Free, Lightweight High Performance (200K context) */
  GLM_4_7_FLASH: 'zai/glm-4.7-flash',
  /** High Performance, Strong Coding, More Versatile (200K context) */
  GLM_4_6: 'zai/glm-4.6',
  /** Native Function Call Support, Thinking Mode Switch Support (128K context) */
  GLM_4_6V: 'zai/glm-4.6v',
  /** Free, Native Function Call Support (128K context) */
  GLM_4_6V_FLASH: 'zai/glm-4.6v-flash',
  /** Better Performance, Strong Reasoning, More Versatile (128K context) */
  GLM_4_5: 'zai/glm-4.5',
  /** Cost-Effective, Lightweight, High Performance (128K context) */
  GLM_4_5_AIR: 'zai/glm-4.5-air',
  /** Multimodal, Flexible Reasoning (64K context) */
  GLM_4_5V: 'zai/glm-4.5v',
} as const

/**
 * Type for Z AI model names
 */
export type ZAIModel = (typeof ZAI_MODELS)[keyof typeof ZAI_MODELS]
