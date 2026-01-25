import * as React from 'react'
import type { SVGProps } from 'react'

const DeepAgents = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="1em"
    height="1em"
    preserveAspectRatio="xMidYMid"
    viewBox="0 0 256 256"
    {...props}
  >
    <defs>
      <linearGradient id="deepagents-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#3B82F6" />
        <stop offset="100%" stopColor="#8B5CF6" />
      </linearGradient>
    </defs>
    <rect width="256" height="256" rx="48" fill="url(#deepagents-gradient)" />
    <path
      fill="white"
      d="M128 48C83.8 48 48 83.8 48 128s35.8 80 80 80 80-35.8 80-80-35.8-80-80-80zm0 144c-35.3 0-64-28.7-64-64s28.7-64 64-64 64 28.7 64 64-28.7 64-64 64z"
    />
    <circle cx="128" cy="128" r="24" fill="white" />
    <circle cx="128" cy="72" r="12" fill="white" opacity="0.6" />
    <circle cx="128" cy="184" r="12" fill="white" opacity="0.6" />
    <circle cx="72" cy="128" r="12" fill="white" opacity="0.6" />
    <circle cx="184" cy="128" r="12" fill="white" opacity="0.6" />
  </svg>
)

export default DeepAgents
