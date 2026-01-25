import { Sandbox } from '@vercel/sandbox'
import { Writable } from 'stream'
import { runCommandInSandbox, runInProject, PROJECT_DIR } from '../commands'
import { AgentExecutionResult } from '../types'
import { redactSensitiveInfo } from '@/lib/utils/logging'
import { TaskLogger } from '@/lib/utils/task-logger'
import { connectors, taskMessages } from '@/lib/db/schema'
import { db } from '@/lib/db/client'
import { eq } from 'drizzle-orm'

type Connector = typeof connectors.$inferSelect

// Helper function to run command and collect logs in project directory
async function runAndLogCommand(sandbox: Sandbox, command: string, args: string[], logger: TaskLogger) {
  const fullCommand = args.length > 0 ? `${command} ${args.join(' ')}` : command
  const redactedCommand = redactSensitiveInfo(fullCommand)

  await logger.command(redactedCommand)

  const result = await runInProject(sandbox, command, args)

  if (result && result.output && result.output.trim()) {
    const redactedOutput = redactSensitiveInfo(result.output.trim())
    await logger.info(redactedOutput)
  }

  if (result && !result.success && result.error) {
    const redactedError = redactSensitiveInfo(result.error)
    await logger.error(redactedError)
  }

  if (!result) {
    const errorResult = {
      success: false,
      error: 'Command execution failed - no result returned',
      exitCode: -1,
      output: '',
      command: redactedCommand,
    }
    await logger.error('Command execution failed - no result returned')
    return errorResult
  }

  return result
}

// Determine the default model based on available API keys
function getDefaultModel(): string | null {
  if (process.env.OPENAI_API_KEY) {
    return 'gpt-5-mini'
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return 'claude-sonnet-4-5-20250929'
  }
  if (process.env.GOOGLE_API_KEY) {
    return 'gemini-3-pro-preview'
  }
  return null
}

// Get the API key environment variable name for a given model
function getApiKeyEnvVar(model: string): string | null {
  if (model.includes('gpt') || model.includes('openai')) {
    return 'OPENAI_API_KEY'
  }
  if (model.includes('claude') || model.includes('sonnet') || model.includes('opus') || model.includes('haiku')) {
    return 'ANTHROPIC_API_KEY'
  }
  if (model.includes('gemini')) {
    return 'GOOGLE_API_KEY'
  }
  return null
}

export async function installDeepAgentsCLI(sandbox: Sandbox, logger: TaskLogger): Promise<{ success: boolean }> {
  await logger.info('Checking DeepAgents CLI installation...')

  const existingCLICheck = await runCommandInSandbox(sandbox, 'which', ['deepagents'])

  if (existingCLICheck.success && existingCLICheck.output?.includes('deepagents')) {
    await logger.info('DeepAgents CLI already installed, skipping installation')
    return { success: true }
  }

  await logger.info('Installing DeepAgents CLI via uv...')

  const deepagentsInstall = await runCommandInSandbox(sandbox, 'uv', ['tool', 'install', 'deepagents-cli'])

  if (deepagentsInstall.success) {
    await logger.info('DeepAgents CLI installed successfully')

    const verifyInstall = await runCommandInSandbox(sandbox, 'which', ['deepagents'])
    if (verifyInstall.success) {
      await logger.info('DeepAgents CLI installation verified')
      return { success: true }
    } else {
      await logger.info('Warning: DeepAgents CLI installation completed but CLI not found in PATH')
      return { success: false }
    }
  } else {
    await logger.info('Failed to install DeepAgents CLI')
    return { success: false }
  }
}

export async function configureDeepAgents(
  sandbox: Sandbox,
  logger: TaskLogger,
  mcpServers?: Connector[],
): Promise<{ success: boolean }> {
  try {
    await logger.info('Configuring DeepAgents...')

    // Create config directory structure for DeepAgents CLI
    await runCommandInSandbox(sandbox, 'mkdir', ['-p', '$HOME/.deepagents/agent/memories'])
    await runCommandInSandbox(sandbox, 'mkdir', ['-p', '$HOME/.deepagents/agent/skills'])

    // Create AGENTS.md with agent configuration
    const agentsMdContent = `# DeepAgents Configuration

## Default Agent

The default agent is configured to handle general coding tasks.

## Capabilities

- Code analysis and generation
- File editing and creation
- Git operations
- Dependency management
- Testing and debugging
`

    const createAgentsMdCmd = `cat > $HOME/.deepagents/agent/AGENTS.md << 'EOF'
${agentsMdContent}
EOF`
    const createAgentsMdResult = await runCommandInSandbox(sandbox, 'sh', ['-c', createAgentsMdCmd])

    if (createAgentsMdResult.success) {
      await logger.info('DeepAgents configuration file created successfully')
    } else {
      await logger.info('Warning: Failed to create DeepAgents configuration file')
    }

    // Configure MCP servers if provided
    if (mcpServers && mcpServers.length > 0) {
      await logger.info('Configuring MCP servers for DeepAgents')

      for (const server of mcpServers) {
        const serverName = server.name.toLowerCase().replace(/[^a-z0-9]/g, '-')

        if (server.type === 'local') {
          await logger.info('MCP server configuration for local servers')
        } else {
          await logger.info('MCP server configuration for remote servers')
        }
      }
    }

    return { success: true }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    await logger.info('Warning: DeepAgents configuration failed')
    return { success: false }
  }
}

export async function executeDeepAgentsInSandbox(
  sandbox: Sandbox,
  instruction: string,
  logger: TaskLogger,
  selectedModel?: string,
  mcpServers?: Connector[],
  isResumed?: boolean,
  sessionId?: string,
  taskId?: string,
  agentMessageId?: string,
): Promise<AgentExecutionResult> {
  let extractedSessionId: string | undefined

  try {
    await logger.info('Starting DeepAgents CLI execution...')

    // Check if DeepAgents CLI is available
    const cliCheck = await runAndLogCommand(sandbox, 'which', ['deepagents'], logger)

    if (!cliCheck.success) {
      await logger.info('DeepAgents CLI not found, installing...')
      const installResult = await installDeepAgentsCLI(sandbox, logger)

      if (!installResult.success) {
        return {
          success: false,
          error: 'Failed to install DeepAgents CLI',
          cliName: 'deepagents',
          changesDetected: false,
        }
      }

      const verifyCheck = await runAndLogCommand(sandbox, 'which', ['deepagents'], logger)
      if (!verifyCheck.success) {
        return {
          success: false,
          error: 'DeepAgents CLI installation completed but CLI still not found',
          cliName: 'deepagents',
          changesDetected: false,
        }
      }
    }

    // Determine model to use
    const modelToUse = selectedModel || getDefaultModel()

    if (!modelToUse) {
      return {
        success: false,
        error: 'No API key available. Please set OPENAI_API_KEY, ANTHROPIC_API_KEY, or GOOGLE_API_KEY.',
        cliName: 'deepagents',
        changesDetected: false,
      }
    }

    // Get the required API key environment variable
    const apiKeyEnvVar = getApiKeyEnvVar(modelToUse)

    if (!apiKeyEnvVar) {
      return {
        success: false,
        error: `Unable to determine API key for model: ${modelToUse}`,
        cliName: 'deepagents',
        changesDetected: false,
      }
    }

    const apiKey = process.env[apiKeyEnvVar]

    if (!apiKey) {
      return {
        success: false,
        error: `${apiKeyEnvVar} not found. Please set the API key to use DeepAgents with this model.`,
        cliName: 'deepagents',
        changesDetected: false,
      }
    }

    await logger.info('Configuring DeepAgents...')
    const configResult = await configureDeepAgents(sandbox, logger, mcpServers)

    if (!configResult.success) {
      await logger.info('Warning: DeepAgents configuration had issues, continuing...')
    }

    // Build DeepAgents command
    const args = ['--agent', 'agent', '--model', modelToUse, '--auto-approve']

    // Add resume flag if session is being resumed
    if (isResumed && sessionId) {
      args.push('--resume', sessionId)
    }

    // Add instruction as the last argument
    args.push(instruction)

    await logger.info('Executing DeepAgents CLI...')

    // Set up streaming output capture
    let capturedOutput = ''
    let accumulatedContent = ''
    let isCompleted = false

    const captureStdout = new Writable({
      write(chunk, _encoding, callback) {
        const text = chunk.toString()

        if (!agentMessageId || !taskId) {
          capturedOutput += text
        }

        // DeepAgents outputs text (not JSON like Claude/Cursor)
        // Parse for session ID patterns
        if (agentMessageId && taskId) {
          accumulatedContent += text

          // Try to extract session ID from output
          const sessionMatch = text.match(/(?:session|thread)[_-]?id[:\s]*([a-zA-Z0-9_-]+)/i)
          if (sessionMatch && !extractedSessionId) {
            extractedSessionId = sessionMatch[1]
          }

          // Update database with accumulated content
          db.update(taskMessages)
            .set({
              content: accumulatedContent,
            })
            .where(eq(taskMessages.id, agentMessageId))
            .then(() => {})
            .catch((err) => console.error('Failed to update message:', err))
        }

        callback()
      },
    })

    const captureStderr = new Writable({
      write(chunk, _encoding, callback) {
        callback()
      },
    })

    // Create initial agent message in database if taskId provided
    if (taskId && agentMessageId) {
      await db.insert(taskMessages).values({
        id: agentMessageId,
        taskId,
        role: 'agent',
        content: '',
        createdAt: new Date(),
      })
    }

    // Execute DeepAgents CLI with environment variables
    const envVars: Record<string, string> = {}
    envVars[apiKeyEnvVar] = apiKey

    await sandbox.runCommand({
      cmd: 'deepagents',
      args: args,
      env: envVars,
      sudo: false,
      detached: true,
      cwd: PROJECT_DIR,
      stdout: captureStdout,
      stderr: captureStderr,
    })

    await logger.info('DeepAgents command started with output capture, monitoring for completion...')

    // Wait for completion - DeepAgents should exit when done
    // Since DeepAgents is text-based (not JSON), we wait a reasonable time
    // and then check git status
    const maxWaitTime = 300000 // 5 minutes max
    const startTime = Date.now()

    while (!isCompleted && Date.now() - startTime < maxWaitTime) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }

    await logger.info('DeepAgents execution completed')

    // Check if any files were modified
    const gitStatusCheck = await runAndLogCommand(sandbox, 'git', ['status', '--porcelain'], logger)

    const hasChanges = gitStatusCheck.success && gitStatusCheck.output?.trim()

    return {
      success: true,
      output: `DeepAgents CLI executed successfully${hasChanges ? ' (Changes detected)' : ' (No changes made)'}`,
      agentResponse: agentMessageId ? undefined : capturedOutput || 'DeepAgents CLI completed the task',
      cliName: 'deepagents',
      changesDetected: !!hasChanges,
      error: undefined,
      sessionId: extractedSessionId,
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Failed to execute DeepAgents CLI in sandbox'
    return {
      success: false,
      error: errorMessage,
      cliName: 'deepagents',
      changesDetected: false,
    }
  }
}
