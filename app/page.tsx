'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { useRAGKnowledgeBase, validateFile, type RAGDocument } from '@/lib/ragKnowledgeBase'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { FiSend, FiUpload, FiFile, FiTrash2, FiMessageSquare, FiChevronLeft, FiChevronRight, FiAlertCircle, FiCheckCircle, FiClock, FiBookOpen, FiTag, FiLoader, FiX, FiInfo, FiSearch, FiHelpCircle, FiInbox } from 'react-icons/fi'

// --- Constants ---
const MANAGER_AGENT_ID = '699f02e4aa1e0d47921de924'
const KB_AGENT_ID = '699f02b6663a82c0405ec941'
const TICKET_AGENT_ID = '699f02d0f2b62a5079542ecd'
const RAG_ID = '699f02a6a098de59fa4002b8'

// --- Interfaces ---
interface TicketInfo {
  ticket_id: string
  subject: string
  priority: string
  status: string
}

interface AgentParsedResponse {
  message: string
  action_taken: string
  ticket_info: TicketInfo | null
  sources: string[]
}

interface ChatMessage {
  id: string
  role: 'user' | 'agent'
  content: string
  timestamp: string
  action_taken?: string
  ticket_info?: TicketInfo | null
  sources?: string[]
  isError?: boolean
}

interface StoredTicket {
  ticket_id: string
  subject: string
  priority: string
  status: string
  created_at: string
}

// --- Agent Info ---
const AGENTS = [
  { id: MANAGER_AGENT_ID, name: 'Support Coordinator', purpose: 'Routes queries to sub-agents' },
  { id: KB_AGENT_ID, name: 'Knowledge Base Agent', purpose: 'Searches knowledge base for answers' },
  { id: TICKET_AGENT_ID, name: 'Ticket Creation Agent', purpose: 'Creates HubSpot support tickets' },
]

// --- Sample Data ---
const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'user',
    content: 'How do I reset my password?',
    timestamp: new Date(Date.now() - 300000).toISOString(),
  },
  {
    id: 'sample-2',
    role: 'agent',
    content: 'To reset your password, navigate to the login page and click "Forgot Password." Enter the email address associated with your account and you will receive a password reset link within a few minutes. Click the link in the email and follow the prompts to create a new password.\n\n**Requirements for the new password:**\n- At least 8 characters\n- One uppercase letter\n- One number\n- One special character\n\nIf you do not receive the email, check your spam folder or contact support for further assistance.',
    timestamp: new Date(Date.now() - 295000).toISOString(),
    action_taken: 'kb_search',
    sources: ['password-reset-guide.pdf', 'account-security-faq.docx'],
    ticket_info: null,
  },
  {
    id: 'sample-3',
    role: 'user',
    content: 'I need to escalate an issue with billing. I was charged twice.',
    timestamp: new Date(Date.now() - 200000).toISOString(),
  },
  {
    id: 'sample-4',
    role: 'agent',
    content: 'I understand you were charged twice for a transaction. I have created a support ticket for our billing team to review this matter urgently. A representative will reach out to you within 24 hours to resolve the duplicate charge.',
    timestamp: new Date(Date.now() - 195000).toISOString(),
    action_taken: 'ticket_created',
    ticket_info: {
      ticket_id: 'TKT-2847',
      subject: 'Duplicate billing charge reported',
      priority: 'high',
      status: 'open',
    },
    sources: [],
  },
]

const SAMPLE_TICKETS: StoredTicket[] = [
  {
    ticket_id: 'TKT-2847',
    subject: 'Duplicate billing charge reported',
    priority: 'high',
    status: 'open',
    created_at: new Date(Date.now() - 195000).toISOString(),
  },
  {
    ticket_id: 'TKT-2831',
    subject: 'Account access issue after migration',
    priority: 'medium',
    status: 'in_progress',
    created_at: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    ticket_id: 'TKT-2810',
    subject: 'Feature request: Dark mode for dashboard',
    priority: 'low',
    status: 'open',
    created_at: new Date(Date.now() - 172800000).toISOString(),
  },
]

// --- Helpers ---
function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5" style={{ lineHeight: '1.65', letterSpacing: '0.01em' }}>
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1 text-foreground">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1 text-foreground">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2 font-serif text-foreground">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm text-foreground/90">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm text-foreground/90">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm text-foreground/90">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-foreground">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function parseAgentResponse(result: Record<string, unknown>): AgentParsedResponse {
  const agentData = (result as Record<string, unknown>)?.result
  let parsed: AgentParsedResponse

  if (typeof agentData === 'string') {
    try {
      parsed = JSON.parse(agentData) as AgentParsedResponse
    } catch {
      parsed = { message: agentData, action_taken: 'general_response', ticket_info: null, sources: [] }
    }
  } else if (typeof agentData === 'object' && agentData !== null) {
    const obj = agentData as Record<string, unknown>
    parsed = {
      message: (typeof obj.message === 'string' ? obj.message : '') || '',
      action_taken: (typeof obj.action_taken === 'string' ? obj.action_taken : '') || 'general_response',
      ticket_info: (obj.ticket_info && typeof obj.ticket_info === 'object') ? obj.ticket_info as TicketInfo : null,
      sources: Array.isArray(obj.sources) ? obj.sources as string[] : [],
    }
  } else {
    const text = typeof (result as Record<string, unknown>)?.message === 'string' ? (result as Record<string, unknown>).message as string : ''
    parsed = { message: text, action_taken: 'general_response', ticket_info: null, sources: [] }
  }

  if (!parsed.message && typeof (result as Record<string, unknown>)?.message === 'string') {
    parsed.message = (result as Record<string, unknown>).message as string
  }

  return {
    message: parsed.message || '',
    action_taken: parsed.action_taken || 'general_response',
    ticket_info: parsed.ticket_info || null,
    sources: Array.isArray(parsed.sources) ? parsed.sources : [],
  }
}

function getPriorityColor(priority: string): string {
  switch (priority?.toLowerCase()) {
    case 'high':
      return 'bg-[hsl(15,55%,38%)] text-white'
    case 'medium':
      return 'bg-[hsl(27,61%,35%)] text-white'
    case 'low':
      return 'bg-[hsl(30,50%,40%)] text-white'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

function getStatusIcon(status: string) {
  switch (status?.toLowerCase()) {
    case 'open':
      return <FiAlertCircle className="w-3.5 h-3.5 text-[hsl(36,60%,31%)]" />
    case 'in_progress':
      return <FiClock className="w-3.5 h-3.5 text-[hsl(27,61%,35%)]" />
    case 'resolved':
    case 'closed':
      return <FiCheckCircle className="w-3.5 h-3.5 text-[hsl(30,50%,40%)]" />
    default:
      return <FiInfo className="w-3.5 h-3.5 text-muted-foreground" />
  }
}

function formatTimestamp(ts: string): string {
  try {
    const d = new Date(ts)
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function getFileTypeBadge(fileType: string): string {
  switch (fileType?.toLowerCase()) {
    case 'pdf':
      return 'PDF'
    case 'docx':
      return 'DOCX'
    case 'txt':
      return 'TXT'
    default:
      return fileType?.toUpperCase() || 'FILE'
  }
}

// --- Inline ErrorBoundary ---
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// --- Ticket Card Inline ---
function TicketCard({ ticket }: { ticket: TicketInfo }) {
  return (
    <Card className="mt-3 border-l-2 border-l-[hsl(36,60%,31%)] bg-card shadow-md">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-2">
          <FiTag className="w-4 h-4 text-[hsl(36,60%,31%)]" />
          <span className="font-serif font-semibold text-sm text-foreground">Ticket Created</span>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Ticket ID</span>
            <Badge variant="outline" className="text-xs font-mono">{ticket?.ticket_id ?? 'N/A'}</Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Subject</span>
            <span className="text-xs text-foreground max-w-[200px] truncate">{ticket?.subject ?? 'N/A'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Priority</span>
            <Badge className={cn('text-xs capitalize', getPriorityColor(ticket?.priority ?? ''))}>{ticket?.priority ?? 'N/A'}</Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Status</span>
            <div className="flex items-center gap-1">
              {getStatusIcon(ticket?.status ?? '')}
              <span className="text-xs capitalize text-foreground">{ticket?.status ?? 'N/A'}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// --- Welcome Screen ---
function WelcomeScreen({ onSuggestionClick }: { onSuggestionClick: (q: string) => void }) {
  const suggestions = [
    'How do I reset my password?',
    'What is your refund policy?',
    'I need help with my account',
  ]

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center max-w-lg">
        <div className="w-16 h-16 rounded-full bg-[hsla(36,60%,31%,0.15)] flex items-center justify-center mx-auto mb-6">
          <FiMessageSquare className="w-8 h-8 text-[hsl(36,60%,31%)]" />
        </div>
        <h2 className="font-serif text-2xl font-bold text-foreground mb-3">Welcome to SupportDesk AI</h2>
        <p className="text-muted-foreground text-sm mb-8" style={{ lineHeight: '1.65' }}>
          Get instant answers from our knowledge base or create support tickets for complex issues.
          Our AI-powered assistant is here to help you 24/7.
        </p>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Try asking</p>
          {suggestions.map((q) => (
            <button
              key={q}
              onClick={() => onSuggestionClick(q)}
              className="w-full text-left px-4 py-3 rounded-lg bg-secondary/60 hover:bg-secondary border border-border/50 hover:border-border text-sm text-foreground transition-all duration-200"
            >
              <FiHelpCircle className="inline w-3.5 h-3.5 mr-2 text-[hsl(36,60%,31%)]" />
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// --- Typing Indicator ---
function TypingIndicator() {
  return (
    <div className="flex items-start gap-3 px-6 py-3">
      <div className="w-8 h-8 rounded-full bg-[hsla(36,60%,31%,0.15)] flex items-center justify-center flex-shrink-0">
        <FiMessageSquare className="w-4 h-4 text-[hsl(36,60%,31%)]" />
      </div>
      <div className="flex-1 space-y-2 pt-1">
        <Skeleton className="h-4 w-3/4 bg-muted" />
        <Skeleton className="h-4 w-1/2 bg-muted" />
        <p className="text-xs text-muted-foreground mt-1">SupportDesk is thinking...</p>
      </div>
    </div>
  )
}

// --- Knowledge Base Panel ---
function KnowledgeBasePanel({
  documents,
  loading,
  error,
  onUpload,
  onDelete,
  uploadProgress,
  isUploading,
}: {
  documents: RAGDocument[] | null
  loading: boolean
  error: string | null
  onUpload: (file: File) => void
  onDelete: (fileName: string) => void
  uploadProgress: number
  isUploading: boolean
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      const file = e.dataTransfer.files[0]
      if (file) {
        const validation = validateFile(file)
        if (validation.valid) {
          onUpload(file)
        }
      }
    },
    [onUpload]
  )

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) {
        const validation = validateFile(file)
        if (validation.valid) {
          onUpload(file)
        }
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    },
    [onUpload]
  )

  const docList = Array.isArray(documents) ? documents : []

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="font-serif font-semibold text-sm text-foreground flex items-center gap-2">
          <FiBookOpen className="w-4 h-4 text-[hsl(36,60%,31%)]" />
          Knowledge Base
        </h3>
        <Badge variant="secondary" className="text-xs">{docList.length}</Badge>
      </div>

      {/* Upload Zone */}
      <div
        onDrop={handleDrop}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          'border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-all duration-200',
          dragOver ? 'border-[hsl(36,60%,31%)] bg-[hsla(36,60%,31%,0.08)]' : 'border-border hover:border-[hsla(36,60%,31%,0.5)] hover:bg-secondary/30'
        )}
      >
        <FiUpload className="w-5 h-5 mx-auto mb-2 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">Drop files or click to upload</p>
        <p className="text-xs text-muted-foreground/70 mt-1">PDF, DOCX, TXT</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt"
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {/* Upload Progress */}
      {isUploading && (
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <FiLoader className="w-3 h-3 animate-spin" />
            <span>Uploading & training...</span>
          </div>
          <Progress value={uploadProgress} className="h-1.5" />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-start gap-2 p-2 rounded-md bg-destructive/10 border border-destructive/20">
          <FiAlertCircle className="w-3.5 h-3.5 text-destructive mt-0.5 flex-shrink-0" />
          <p className="text-xs text-destructive">{error}</p>
        </div>
      )}

      {/* Document List */}
      <div className="space-y-1.5">
        {loading && docList.length === 0 ? (
          <>
            <Skeleton className="h-10 w-full bg-muted rounded-md" />
            <Skeleton className="h-10 w-full bg-muted rounded-md" />
          </>
        ) : docList.length === 0 ? (
          <div className="text-center py-4">
            <FiInbox className="w-5 h-5 mx-auto text-muted-foreground/50 mb-1" />
            <p className="text-xs text-muted-foreground">No documents yet</p>
          </div>
        ) : (
          docList.map((doc) => (
            <div
              key={doc?.fileName ?? Math.random().toString()}
              className="flex items-center justify-between p-2.5 rounded-md bg-muted/50 hover:bg-muted transition-colors group"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <FiFile className="w-3.5 h-3.5 text-[hsl(36,60%,31%)] flex-shrink-0" />
                <span className="text-xs text-foreground truncate">{doc?.fileName ?? 'Unknown'}</span>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">{getFileTypeBadge(doc?.fileType ?? '')}</Badge>
                {doc?.status && (
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] px-1.5 py-0',
                      doc.status === 'active' && 'border-green-600/30 text-green-500',
                      doc.status === 'processing' && 'border-yellow-600/30 text-yellow-500',
                      doc.status === 'failed' && 'border-red-600/30 text-red-500'
                    )}
                  >
                    {doc.status}
                  </Badge>
                )}
                <button
                  onClick={(e) => { e.stopPropagation(); onDelete(doc?.fileName ?? '') }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10 transition-all"
                >
                  <FiTrash2 className="w-3 h-3 text-destructive" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// --- Ticket History Panel ---
function TicketHistoryPanel({ tickets }: { tickets: StoredTicket[] }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="font-serif font-semibold text-sm text-foreground flex items-center gap-2">
          <FiTag className="w-4 h-4 text-[hsl(36,60%,31%)]" />
          Ticket History
        </h3>
        <Badge variant="secondary" className="text-xs">{tickets.length}</Badge>
      </div>

      {tickets.length === 0 ? (
        <div className="text-center py-4">
          <FiInbox className="w-5 h-5 mx-auto text-muted-foreground/50 mb-1" />
          <p className="text-xs text-muted-foreground">No tickets created yet</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {tickets.map((ticket) => (
            <Popover key={ticket.ticket_id}>
              <PopoverTrigger asChild>
                <button className="w-full text-left p-2.5 rounded-md bg-muted/50 hover:bg-muted transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono text-muted-foreground">{ticket.ticket_id}</span>
                    <Badge className={cn('text-[10px] capitalize', getPriorityColor(ticket.priority))}>{ticket.priority}</Badge>
                  </div>
                  <p className="text-xs text-foreground truncate">{ticket.subject}</p>
                  <div className="flex items-center gap-1 mt-1">
                    {getStatusIcon(ticket.status)}
                    <span className="text-[10px] text-muted-foreground capitalize">{ticket.status?.replace('_', ' ')}</span>
                    <span className="text-[10px] text-muted-foreground/50 ml-auto">{formatTimestamp(ticket.created_at)}</span>
                  </div>
                </button>
              </PopoverTrigger>
              <PopoverContent side="right" className="w-72 bg-card border-border">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <FiTag className="w-4 h-4 text-[hsl(36,60%,31%)]" />
                    <span className="font-serif font-semibold text-sm">Ticket Details</span>
                  </div>
                  <Separator />
                  <div className="space-y-2">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Ticket ID</p>
                      <p className="text-xs font-mono text-foreground">{ticket.ticket_id}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Subject</p>
                      <p className="text-xs text-foreground">{ticket.subject}</p>
                    </div>
                    <div className="flex gap-4">
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Priority</p>
                        <Badge className={cn('text-[10px] capitalize mt-0.5', getPriorityColor(ticket.priority))}>{ticket.priority}</Badge>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Status</p>
                        <div className="flex items-center gap-1 mt-0.5">
                          {getStatusIcon(ticket.status)}
                          <span className="text-xs capitalize text-foreground">{ticket.status?.replace('_', ' ')}</span>
                        </div>
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Created</p>
                      <p className="text-xs text-foreground">{formatTimestamp(ticket.created_at)}</p>
                    </div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          ))}
        </div>
      )}
    </div>
  )
}

// --- Agent Status Footer ---
function AgentStatusFooter({ activeAgentId }: { activeAgentId: string | null }) {
  return (
    <div className="p-3 border-t border-border">
      <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2 font-semibold">Agent Status</p>
      <div className="space-y-1">
        {AGENTS.map((agent) => (
          <div key={agent.id} className="flex items-center gap-2">
            <div className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', activeAgentId === agent.id ? 'bg-[hsl(36,60%,31%)] animate-pulse' : 'bg-muted-foreground/30')} />
            <span className="text-[10px] text-foreground/70 truncate">{agent.name}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// --- Main Page ---
export default function Page() {
  // Session
  const [sessionId, setSessionId] = useState('')
  useEffect(() => {
    setSessionId(crypto.randomUUID())
  }, [])

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(true)

  // Sample data toggle
  const [showSampleData, setShowSampleData] = useState(false)

  // Tickets state
  const [tickets, setTickets] = useState<StoredTicket[]>([])

  // KB state
  const rag = useRAGKnowledgeBase()
  const [uploadProgress, setUploadProgress] = useState(0)
  const [isUploading, setIsUploading] = useState(false)

  // Scroll ref
  const chatEndRef = useRef<HTMLDivElement>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)

  // Fetch documents on mount
  useEffect(() => {
    rag.fetchDocuments(RAG_ID)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto scroll
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // Sample data
  const displayMessages = showSampleData && messages.length === 0 ? SAMPLE_MESSAGES : messages
  const displayTickets = showSampleData && tickets.length === 0 ? SAMPLE_TICKETS : tickets

  // Send message
  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim() || isLoading) return

      setChatError(null)
      const userMsg: ChatMessage = {
        id: Date.now().toString() + '-user',
        role: 'user',
        content: content.trim(),
        timestamp: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, userMsg])
      setInputValue('')
      setIsLoading(true)
      setActiveAgentId(MANAGER_AGENT_ID)

      try {
        const result = await callAIAgent(content.trim(), MANAGER_AGENT_ID, { session_id: sessionId })

        if (result.success) {
          const parsed = parseAgentResponse(result.response as unknown as Record<string, unknown>)

          const agentMsg: ChatMessage = {
            id: Date.now().toString() + '-agent',
            role: 'agent',
            content: parsed.message,
            timestamp: new Date().toISOString(),
            action_taken: parsed.action_taken,
            ticket_info: parsed.ticket_info,
            sources: parsed.sources,
          }
          setMessages((prev) => [...prev, agentMsg])

          // If ticket was created, add to sidebar
          if (parsed.action_taken === 'ticket_created' && parsed.ticket_info) {
            const newTicket: StoredTicket = {
              ticket_id: parsed.ticket_info.ticket_id,
              subject: parsed.ticket_info.subject,
              priority: parsed.ticket_info.priority,
              status: parsed.ticket_info.status,
              created_at: new Date().toISOString(),
            }
            setTickets((prev) => [newTicket, ...prev])
          }
        } else {
          const errorText = result.error || 'An error occurred while processing your request.'
          setChatError(errorText)
          const errorMsg: ChatMessage = {
            id: Date.now().toString() + '-error',
            role: 'agent',
            content: errorText,
            timestamp: new Date().toISOString(),
            isError: true,
          }
          setMessages((prev) => [...prev, errorMsg])
        }
      } catch (err) {
        const errorText = err instanceof Error ? err.message : 'An unexpected error occurred.'
        setChatError(errorText)
        const errorMsg: ChatMessage = {
          id: Date.now().toString() + '-error',
          role: 'agent',
          content: errorText,
          timestamp: new Date().toISOString(),
          isError: true,
        }
        setMessages((prev) => [...prev, errorMsg])
      } finally {
        setIsLoading(false)
        setActiveAgentId(null)
      }
    },
    [isLoading, sessionId]
  )

  // Handle KB upload
  const handleUpload = useCallback(
    async (file: File) => {
      setIsUploading(true)
      setUploadProgress(10)
      const interval = setInterval(() => {
        setUploadProgress((prev) => (prev >= 90 ? 90 : prev + 15))
      }, 500)

      await rag.uploadDocument(RAG_ID, file)

      clearInterval(interval)
      setUploadProgress(100)
      setTimeout(() => {
        setIsUploading(false)
        setUploadProgress(0)
      }, 800)
    },
    [rag]
  )

  // Handle KB delete
  const handleDelete = useCallback(
    async (fileName: string) => {
      if (fileName) {
        await rag.removeDocuments(RAG_ID, [fileName])
      }
    },
    [rag]
  )

  // Handle key down
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        sendMessage(inputValue)
      }
    },
    [inputValue, sendMessage]
  )

  return (
    <ErrorBoundary>
      <TooltipProvider>
        <div className="min-h-screen h-screen flex bg-background text-foreground overflow-hidden">
          {/* Sidebar */}
          <div
            className={cn(
              'flex flex-col border-r border-border bg-card transition-all duration-300 flex-shrink-0',
              sidebarOpen ? 'w-[280px]' : 'w-0 overflow-hidden'
            )}
          >
            {/* Sidebar Header */}
            <div className="p-4 border-b border-border flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[hsla(36,60%,31%,0.15)] flex items-center justify-center">
                  <FiBookOpen className="w-4 h-4 text-[hsl(36,60%,31%)]" />
                </div>
                <div>
                  <h2 className="font-serif font-bold text-sm text-foreground">Resources</h2>
                  <p className="text-[10px] text-muted-foreground">Knowledge & Tickets</p>
                </div>
              </div>
            </div>

            {/* Sidebar Content */}
            <ScrollArea className="flex-1">
              <div className="p-4 space-y-6">
                {/* Knowledge Base */}
                <KnowledgeBasePanel
                  documents={rag.documents}
                  loading={rag.loading}
                  error={rag.error}
                  onUpload={handleUpload}
                  onDelete={handleDelete}
                  uploadProgress={uploadProgress}
                  isUploading={isUploading}
                />

                <Separator />

                {/* Ticket History */}
                <TicketHistoryPanel tickets={displayTickets} />
              </div>
            </ScrollArea>

            {/* Agent Status */}
            <AgentStatusFooter activeAgentId={activeAgentId} />
          </div>

          {/* Main Chat Area */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-card flex-shrink-0">
              <div className="flex items-center gap-3">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => setSidebarOpen((prev) => !prev)}
                      className="p-1.5 rounded-md hover:bg-secondary transition-colors"
                    >
                      {sidebarOpen ? <FiChevronLeft className="w-4 h-4 text-muted-foreground" /> : <FiChevronRight className="w-4 h-4 text-muted-foreground" />}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">{sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}</TooltipContent>
                </Tooltip>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-serif text-xl font-bold text-foreground tracking-tight">SupportDesk AI</h1>
                    <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  </div>
                  <p className="text-xs text-muted-foreground">Intelligent support with knowledge base search & ticket creation</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Sample Data</span>
                  <Switch
                    checked={showSampleData}
                    onCheckedChange={setShowSampleData}
                  />
                </div>
              </div>
            </div>

            {/* Chat Area */}
            <div className="flex-1 overflow-hidden flex flex-col">
              {displayMessages.length === 0 && !isLoading ? (
                <WelcomeScreen onSuggestionClick={sendMessage} />
              ) : (
                <ScrollArea className="flex-1" ref={scrollAreaRef}>
                  <div className="px-6 py-4 space-y-1">
                    {displayMessages.map((msg) => (
                      <div key={msg.id} className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                        <div className={cn('max-w-[75%] py-3', msg.role === 'user' ? 'items-end' : 'items-start')}>
                          {msg.role === 'agent' && (
                            <div className="flex items-start gap-3">
                              <div className="w-8 h-8 rounded-full bg-[hsla(36,60%,31%,0.15)] flex items-center justify-center flex-shrink-0 mt-0.5">
                                <FiMessageSquare className="w-4 h-4 text-[hsl(36,60%,31%)]" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className={cn('rounded-lg p-4', msg.isError ? 'bg-destructive/10 border border-destructive/20' : 'bg-card border border-border shadow-sm')}>
                                  {msg.isError ? (
                                    <div className="flex items-start gap-2">
                                      <FiAlertCircle className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" />
                                      <p className="text-sm text-destructive">{msg.content}</p>
                                    </div>
                                  ) : (
                                    renderMarkdown(msg.content)
                                  )}
                                </div>

                                {/* Sources */}
                                {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                                  <div className="flex items-center flex-wrap gap-1.5 mt-2">
                                    <FiSearch className="w-3 h-3 text-muted-foreground" />
                                    {msg.sources.map((src, idx) => (
                                      <Badge key={idx} variant="outline" className="text-[10px] px-1.5 py-0 border-[hsla(36,60%,31%,0.3)] text-muted-foreground">
                                        {typeof src === 'string' ? src : String(src)}
                                      </Badge>
                                    ))}
                                  </div>
                                )}

                                {/* Ticket Info */}
                                {msg.action_taken === 'ticket_created' && msg.ticket_info && (
                                  <TicketCard ticket={msg.ticket_info} />
                                )}

                                {/* Action Badge */}
                                {msg.action_taken && msg.action_taken !== 'general_response' && msg.action_taken !== 'ticket_created' && (
                                  <div className="mt-2">
                                    <Badge variant="outline" className="text-[10px] capitalize border-[hsla(36,60%,31%,0.3)] text-[hsl(36,60%,31%)]">
                                      {msg.action_taken === 'kb_search' ? 'Knowledge Base' : msg.action_taken?.replace('_', ' ')}
                                    </Badge>
                                  </div>
                                )}

                                <p className="text-[10px] text-muted-foreground/50 mt-1.5">{formatTimestamp(msg.timestamp)}</p>
                              </div>
                            </div>
                          )}

                          {msg.role === 'user' && (
                            <div className="flex flex-col items-end">
                              <div className="rounded-lg p-4 bg-[hsla(36,60%,31%,0.08)] border border-[hsla(36,60%,31%,0.15)]">
                                <p className="text-sm text-foreground" style={{ lineHeight: '1.65' }}>{msg.content}</p>
                              </div>
                              <p className="text-[10px] text-muted-foreground/50 mt-1.5">{formatTimestamp(msg.timestamp)}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {isLoading && <TypingIndicator />}

                    <div ref={chatEndRef} />
                  </div>
                </ScrollArea>
              )}

              {/* Error Banner */}
              {chatError && !isLoading && (
                <div className="mx-6 mb-2 flex items-center gap-2 p-2 rounded-md bg-destructive/10 border border-destructive/20">
                  <FiAlertCircle className="w-3.5 h-3.5 text-destructive flex-shrink-0" />
                  <p className="text-xs text-destructive flex-1">{chatError}</p>
                  <button onClick={() => setChatError(null)} className="p-0.5 hover:bg-destructive/10 rounded">
                    <FiX className="w-3 h-3 text-destructive" />
                  </button>
                </div>
              )}

              {/* Input Bar */}
              <div className="px-6 py-4 border-t border-border bg-card flex-shrink-0">
                <div className="flex items-center gap-3">
                  <div className="flex-1 relative">
                    <Input
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Describe your issue..."
                      disabled={isLoading}
                      className="pr-4 bg-input border-border text-foreground placeholder:text-muted-foreground/50 h-11 text-sm"
                      style={{ letterSpacing: '0.01em' }}
                    />
                  </div>
                  <Button
                    onClick={() => sendMessage(inputValue)}
                    disabled={!inputValue.trim() || isLoading}
                    className="h-11 px-5 bg-[hsl(36,60%,31%)] hover:bg-[hsl(36,60%,38%)] text-white border-0"
                  >
                    {isLoading ? (
                      <FiLoader className="w-4 h-4 animate-spin" />
                    ) : (
                      <FiSend className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </TooltipProvider>
    </ErrorBoundary>
  )
}
