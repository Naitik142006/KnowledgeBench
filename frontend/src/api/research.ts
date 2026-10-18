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
  sources: SourceResponse[];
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
