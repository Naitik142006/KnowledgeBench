import axios from "axios";

export interface PipelineEvaluationSummary {
  pipeline_type: string;
  pipeline_name: string;
  win_rate: number;
  avg_score: number;
  avg_factual_correctness: number;
  avg_citation_precision: number;
  avg_hallucination_rate: number;
  avg_latency_ms: number;
  total_runs: number;
}

export interface TrendPoint {
  label: string;
  rag_score: number;
  okf_score: number;
  hybrid_score: number;
}

export interface CategoryAccuracy {
  category: string;
  rag: number;
  okf: number;
  hybrid: number;
}

export interface DashboardStatsResponse {
  overall_win_rate: number;
  avg_factual_score: number;
  citation_accuracy: number;
  total_evaluated_runs: number;
  pipelines: PipelineEvaluationSummary[];
  trend_history: TrendPoint[];
  category_accuracies: CategoryAccuracy[];
  winner_distribution: Record<string, number>;
  last_updated: string;
}

export const fetchEvaluationStats = async (): Promise<DashboardStatsResponse> => {
  const response = await axios.get<DashboardStatsResponse>("/api/evaluations/stats");
  return response.data;
};

export const triggerBenchmarkRun = async (
  questionsCount: number = 5
): Promise<any> => {
  const response = await axios.post("/api/evaluations/benchmark/run", {
    dataset_name: "Standard Science & AI Benchmark v1",
    questions_count: questionsCount,
  });
  return response.data;
};
