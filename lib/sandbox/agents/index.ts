import { Sandbox } from '@vercel/sandbox'
import { AgentExecutionResult } from '../types'
import { executeClaudeInSandbox } from './claude'
import { executeCodexInSandbox } from './codex'
import { executeCopilotInSandbox } from './copilot'
import { executeCursorInSandbox } from './cursor'
import { executeGeminiInSandbox } from './gemini'
import { executeOpenCodeInSandbox } from './opencode'
import { TaskLogger } from '@/lib/utils/task-logger'
import { Connector } from '@/lib/db/schema'
import { AgentMode, AgentContext } from '@/lib/sandbox/workflow/types'
import { executeAgentMode as executeAgentModeFunction } from './modes'

export type AgentType = 'claude' | 'codex' | 'copilot' | 'cursor' | 'gemini' | 'opencode'

// Re-export types
export type { AgentExecutionResult } from '../types'
export type { AgentMode } from '@/lib/sandbox/workflow/types'

// Re-export agent mode functions
export { executeAgentMode } from './modes'

// Main agent execution function
export async function executeAgentInSandbox(
  sandbox: Sandbox,
  instruction: string,
  agentType: AgentType,
  logger: TaskLogger,
  selectedModel?: string,
  mcpServers?: Connector[],
  onCancellationCheck?: () => Promise<boolean>,
  apiKeys?: {
    OPENAI_API_KEY?: string
    GEMINI_API_KEY?: string
    CURSOR_API_KEY?: string
    ANTHROPIC_API_KEY?: string
    AI_GATEWAY_API_KEY?: string
    ZAI_API_KEY?: string
  },
  isResumed?: boolean,
  sessionId?: string,
  taskId?: string,
  agentMessageId?: string,
): Promise<AgentExecutionResult> {
  // Check for cancellation before starting agent execution
  if (onCancellationCheck && (await onCancellationCheck())) {
    await logger.info('Task was cancelled before agent execution')
    return {
      success: false,
      error: 'Task was cancelled',
      cliName: agentType,
      changesDetected: false,
    }
  }

  // For Copilot agent, get the GitHub token from the user's GitHub account
  let githubToken: string | undefined
  if (agentType === 'copilot') {
    const { getUserGitHubToken } = await import('@/lib/github/user-token')
    githubToken = (await getUserGitHubToken()) || undefined
  }

  // Temporarily override process.env with user's API keys if provided
  const originalEnv = {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    CURSOR_API_KEY: process.env.CURSOR_API_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
    ZAI_API_KEY: process.env.ZAI_API_KEY,
    GH_TOKEN: process.env.GH_TOKEN,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
  }

  if (apiKeys?.OPENAI_API_KEY) process.env.OPENAI_API_KEY = apiKeys.OPENAI_API_KEY
  if (apiKeys?.GEMINI_API_KEY) process.env.GEMINI_API_KEY = apiKeys.GEMINI_API_KEY
  if (apiKeys?.CURSOR_API_KEY) process.env.CURSOR_API_KEY = apiKeys.CURSOR_API_KEY
  if (apiKeys?.ANTHROPIC_API_KEY) process.env.ANTHROPIC_API_KEY = apiKeys.ANTHROPIC_API_KEY
  if (apiKeys?.AI_GATEWAY_API_KEY) process.env.AI_GATEWAY_API_KEY = apiKeys.AI_GATEWAY_API_KEY
  if (apiKeys?.ZAI_API_KEY) process.env.ZAI_API_KEY = apiKeys.ZAI_API_KEY
  if (githubToken) {
    process.env.GH_TOKEN = githubToken
    process.env.GITHUB_TOKEN = githubToken
  }

  try {
    switch (agentType) {
      case 'claude':
        return await executeClaudeInSandbox(
          sandbox,
          instruction,
          logger,
          selectedModel,
          mcpServers,
          isResumed,
          sessionId,
          taskId,
          agentMessageId,
        )

      case 'codex':
        return await executeCodexInSandbox(
          sandbox,
          instruction,
          logger,
          selectedModel,
          mcpServers,
          isResumed,
          sessionId,
        )

      case 'copilot':
        return await executeCopilotInSandbox(
          sandbox,
          instruction,
          logger,
          selectedModel,
          mcpServers,
          isResumed,
          sessionId,
          taskId,
        )

      case 'cursor':
        return await executeCursorInSandbox(
          sandbox,
          instruction,
          logger,
          selectedModel,
          mcpServers,
          isResumed,
          sessionId,
          taskId,
        )

      case 'gemini':
        return await executeGeminiInSandbox(sandbox, instruction, logger, selectedModel, mcpServers)

      case 'opencode':
        return await executeOpenCodeInSandbox(
          sandbox,
          instruction,
          logger,
          selectedModel,
          mcpServers,
          isResumed,
          sessionId,
        )

      default:
        return {
          success: false,
          error: `Unknown agent type: ${agentType}`,
          cliName: agentType,
          changesDetected: false,
        }
    }
  } finally {
    // Restore original environment variables
    process.env.OPENAI_API_KEY = originalEnv.OPENAI_API_KEY
    process.env.GEMINI_API_KEY = originalEnv.GEMINI_API_KEY
    process.env.CURSOR_API_KEY = originalEnv.CURSOR_API_KEY
    process.env.ANTHROPIC_API_KEY = originalEnv.ANTHROPIC_API_KEY
    process.env.AI_GATEWAY_API_KEY = originalEnv.AI_GATEWAY_API_KEY
    process.env.ZAI_API_KEY = originalEnv.ZAI_API_KEY
    process.env.GH_TOKEN = originalEnv.GH_TOKEN
    process.env.GITHUB_TOKEN = originalEnv.GITHUB_TOKEN
  }
}

/**
 * Execute an agent mode (planner, reviewer, explainer) using AI text generation
 *
 * This function executes specialized agent modes that use AI package for
 * text generation rather than CLI tools. These modes are designed for planning,
 * reviewing, and explaining code rather than making direct code changes.
 *
 * @param mode - The agent mode to execute (planner, reviewer, explainer)
 * @param input - The input prompt or context for agent
 * @param options - Optional configuration for agent mode
 * @returns Agent execution result with structured output
 *
 * @example
 * ```ts
 * const result = await executeAgentModeInSandbox(
 *   'planner',
 *   'Create a REST API for user management'
 * )
 * if (result.success && result.output) {
 *   const plan = JSON.parse(result.output)
 *   console.log(plan.architecture)
 * }
 * ```
 */
export async function executeAgentModeInSandbox(
  mode: AgentMode,
  input: string,
  options?: {
    model?: string
    temperature?: number
    context?: AgentContext
    modeOptions?: Record<string, unknown>
  },
): Promise<AgentExecutionResult> {
  try {
    const result = await executeAgentModeFunction({
      mode,
      input,
      model: options?.model,
      temperature: options?.temperature,
      context: options?.context,
      modeOptions: options?.modeOptions,
    })

    return result
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Failed to execute agent mode'
    return {
      success: false,
      error: errorMessage,
      mode,
    }
  }
}
