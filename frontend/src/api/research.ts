import axios from "axios";

export interface Citation {
  number: number;
  source_id: string;
  title: string;
  url: string;
  snippet: string;
}

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
}

export interface RAGAnswer {
  answer: string;
  citations: Citation[];
  token_usage: TokenUsage;
  latency_ms: number;
  model: string;
  score: number;
}

export interface PipelineAnswerResult {
  pipeline_type: "rag" | "okf" | "hybrid";
  pipeline_name: string;
  answer: string;
  score: number;
  latency_ms: number;
  token_usage: Record<string, any>;
  model: string;
  citations_count: number;
  strengths: string[];
  weaknesses: string[];
  winner: boolean;
}

export interface ConceptGraphNode {
  id: string;
  label: string;
  type: string;
  description: string;
  confidence: number;
  citations_count: number;
  tags: string[];
}

export interface ConceptGraphEdge {
  source: string;
  target: string;
  label: string;
  relation_type: string;
  weight: number;
}

export interface ConceptGraphResponse {
  nodes: ConceptGraphNode[];
  edges: ConceptGraphEdge[];
  total_concepts: number;
  bundle_id?: string | null;
  git_commit_sha?: string | null;
}

export interface SourceResponse {
  id: string;
  connector: string;
  source_id: string;
  title: string;
  url: string;
  snippet: string;
  published_at?: string | null;
}

export interface ResearchStatusResponse {
  request_id: string;
  status: string;
  step: number;
  step_label: string;
  sources_count: number;
  rag_answer?: RAGAnswer | null;
  okf_answer?: PipelineAnswerResult | null;
  hybrid_answer?: PipelineAnswerResult | null;
  winner_pipeline: string;
  sources: SourceResponse[];
  concept_graph?: ConceptGraphResponse | null;
  git_commit_sha?: string | null;
}

export interface CreateResearchPayload {
  question: string;
  sources?: string[];
  time_range?: string;
}

export const executeResearch = async (
  payload: CreateResearchPayload
): Promise<ResearchStatusResponse> => {
  const response = await axios.post<ResearchStatusResponse>("/api/research/", payload, {
    headers: {
      "Content-Type": "application/json",
    },
  });
  return response.data;
};

export const fetchResearchStatus = async (
  requestId: string
): Promise<ResearchStatusResponse> => {
  const response = await axios.get<ResearchStatusResponse>(
    `/api/research/${requestId}/status`
  );
  return response.data;
};

export const fetchLatestGraph = async (): Promise<ConceptGraphResponse> => {
  const response = await axios.get<ConceptGraphResponse>("/api/research/latest/graph");
  return response.data;
};

export const fetchLatestComparison = async (): Promise<any> => {
  const response = await axios.get<any>("/api/research/latest/compare");
  return response.data;
};
