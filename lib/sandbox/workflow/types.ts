/**
 * TypeScript types for multi-agent workflow orchestration
 *
 * This file defines the core types used for managing workflows,
 * workflow steps, and agent context passing in the multi-agent system.
 */

// Workflow type enumeration
export type WorkflowType = 'single' | 'sequential' | 'parallel' | 'orchestrated'

// Workflow status enumeration
export type WorkflowStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'

// Step status enumeration
export type StepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped'

// Agent mode enumeration - specialized agent roles
export type AgentMode = 'coder' | 'planner' | 'reviewer' | 'explainer'

/**
 * Workflow interface - represents a multi-agent workflow
 */
export interface Workflow {
  id: string
  userId: string
  name: string
  description: string | null
  type: WorkflowType
  status: WorkflowStatus
  createdAt: Date
  updatedAt: Date
}

/**
 * WorkflowStep interface - represents a single step in a workflow
 */
export interface WorkflowStep {
  id: string
  workflowId: string
  agentType: string // claude, cursor, gemini, etc.
  agentMode: AgentMode
  instruction: string
  executionOrder: number
  dependencies: string[] | null // Step IDs this step depends on
  status: StepStatus
  contextData: unknown | null // Context passed between steps
  result: unknown | null // Step execution result
  createdAt: Date
  updatedAt: Date
}

/**
 * AgentContext interface - context passed between agents in a workflow
 */
export interface AgentContext {
  /** Results from previous agent executions */
  previousResults?: AgentExecutionResult[]
  /** Implementation plan from planner agent */
  previousPlan?: string
  /** Code changes made by coder agents */
  codeChanges?: string
  /** Review findings from reviewer agent */
  reviewFindings?: ReviewFinding[]
  /** Explanation from explainer agent */
  explanation?: string
  /** Additional metadata about the workflow execution */
  metadata?: {
    /** Repository URL */
    repository?: string
    /** Branch name */
    branch?: string
    /** Files modified during execution */
    filesModified?: string[]
  }
  /** Original prompt from user */
  prompt?: string
}

/**
 * AgentExecutionResult interface - result from executing an agent
 */
export interface AgentExecutionResult {
  /** Whether the execution was successful */
  success: boolean
  /** Agent mode that was executed */
  mode: AgentMode
  /** Type of output produced */
  outputType?: string
  /** Output from the agent */
  output?: string
  /** Any error that occurred */
  error?: string
  /** Additional metadata */
  metadata?: Record<string, unknown>
}

/**
 * ReviewFinding interface - represents a finding from code review
 */
export interface ReviewFinding {
  /** Severity level of the finding */
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info'
  /** Category of the finding */
  category: 'bug' | 'security' | 'performance' | 'quality' | 'best-practice'
  /** Location in the code (file path, line number) */
  location?: string
  /** Description of the finding */
  description: string
  /** Suggested fix or improvement */
  suggestion?: string
}

/**
 * ImplementationPlan interface - represents a plan from the planner agent
 */
export interface ImplementationPlan {
  /** High-level architecture overview */
  architecture: string
  /** File structure changes */
  fileStructure: FileChange[]
  /** Step-by-step implementation steps */
  steps: ImplementationStep[]
  /** Dependencies that need to be installed */
  dependencies: string[]
  /** Potential risks and considerations */
  risks: string[]
}

/**
 * FileChange interface - represents a file change in the implementation plan
 */
export interface FileChange {
  /** Path to the file */
  path: string
  /** Type of change */
  action: 'create' | 'modify' | 'delete'
  /** Description of the change */
  description: string
}

/**
 * ImplementationStep interface - represents a step in the implementation plan
 */
export interface ImplementationStep {
  /** Order of the step */
  order: number
  /** Description of what needs to be done */
  description: string
  /** Files involved in this step */
  files: string[]
  /** Estimated complexity */
  estimatedComplexity: 'low' | 'medium' | 'high'
}

/**
 * WorkflowExecutionOptions interface - options for executing a workflow
 */
export interface WorkflowExecutionOptions {
  /** Repository URL to work with */
  repoUrl?: string
  /** Whether to install dependencies */
  installDependencies?: boolean
  /** Maximum sandbox duration in seconds */
  maxDuration?: number
  /** Whether to keep the sandbox alive */
  keepAlive?: boolean
  /** Whether to enable browser access */
  enableBrowser?: boolean
  /** MCP servers to use */
  mcpServers?: Array<{
    id: string
    name: string
    type: 'local' | 'remote'
    command?: string
    baseUrl?: string
  }>
  /** API keys to use for various services */
  apiKeys?: {
    anthropic?: string
    openai?: string
    cursor?: string
    gemini?: string
    aigateway?: string
    zai?: string
  }
  /** Callback for checking cancellation */
  onCancellationCheck?: () => Promise<boolean>
}

/**
 * WorkflowResult interface - result of executing a workflow
 */
export interface WorkflowResult {
  /** Final status of the workflow */
  status: WorkflowStatus
  /** Results from each step */
  results: Map<string, AgentExecutionResult>
  /** Overall error if workflow failed */
  error?: string
  /** Total execution time in milliseconds */
  executionTime?: number
}

/**
 * WorkflowConfig interface - configuration for creating a workflow
 */
export interface WorkflowConfig {
  /** Type of workflow */
  type: WorkflowType
  /** Steps in the workflow */
  steps: WorkflowStepConfig[]
  /** Additional configuration options */
  options?: WorkflowExecutionOptions
}

/**
 * WorkflowStepConfig interface - configuration for a workflow step
 */
export interface WorkflowStepConfig {
  /** Agent type to use (claude, cursor, etc.) */
  agentType: string
  /** Agent mode to use */
  agentMode: AgentMode
  /** Model to use (optional, uses default if not specified) */
  model?: string
  /** Instruction for the agent */
  instruction: string
  /** Step IDs this step depends on */
  dependsOn?: string[]
  /** Execution order (for sequential workflows) */
  executionOrder?: number
}

/**
 * WorkflowProgress interface - represents the progress of a workflow
 */
export interface WorkflowProgress {
  /** Workflow ID */
  workflowId: string
  /** Current status */
  status: WorkflowStatus
  /** Number of completed steps */
  completedSteps: number
  /** Total number of steps */
  totalSteps: number
  /** Progress percentage (0-100) */
  progress: number
  /** Current step being executed */
  currentStep?: string
  /** Overall error if workflow failed */
  error?: string
}

/**
 * AgentModeConfig interface - configuration for a specific agent mode
 */
export interface AgentModeConfig {
  /** Agent mode */
  mode: AgentMode
  /** System prompt for the agent */
  systemPrompt: string
  /** Capabilities of this mode */
  capabilities: string[]
  /** Expected input format */
  inputFormat: string
  /** Expected output format */
  outputFormat: string
}

/**
 * Predefined configurations for each agent mode
 */
export const AGENT_MODE_CONFIGS: Record<AgentMode, AgentModeConfig> = {
  coder: {
    mode: 'coder',
    systemPrompt: 'You are an expert coding assistant. Write, modify, and debug code based on user requirements.',
    capabilities: ['write-code', 'edit-files', 'debug', 'run-commands'],
    inputFormat: 'user-prompt',
    outputFormat: 'code-changes',
  },
  planner: {
    mode: 'planner',
    systemPrompt:
      'You are an expert software architect. Analyze requirements and create detailed implementation plans.',
    capabilities: ['analyze-requirements', 'design-architecture', 'break-down-tasks', 'estimate-complexity'],
    inputFormat: 'user-prompt',
    outputFormat: 'implementation-plan',
  },
  reviewer: {
    mode: 'reviewer',
    systemPrompt:
      'You are an expert code reviewer. Analyze code for bugs, security issues, performance problems, and best practices.',
    capabilities: ['analyze-code', 'find-bugs', 'security-audit', 'performance-review', 'best-practices'],
    inputFormat: 'code-context',
    outputFormat: 'review-report',
  },
  explainer: {
    mode: 'explainer',
    systemPrompt:
      'You are an expert technical writer. Explain code, architecture, and concepts in clear, understandable terms.',
    capabilities: ['explain-code', 'document-architecture', 'clarify-concepts', 'generate-docs'],
    inputFormat: 'code-context',
    outputFormat: 'explanation',
  },
}
