export type ElectionStatus = "upcoming" | "open" | "closed";

export interface Election {
  id: string;
  title: string;
  subtitle: string;
  status: ElectionStatus;
  show_live_results_publicly: boolean;
  require_ip_lock: boolean;
  created_at: string;
  updated_at: string;
}

export interface Candidate {
  id: string;
  election_id: string;
  candidate_number: number;
  name: string;
  tagline: string;
  vision: string;
  mission: string;
  program_unggulan: string;
  photo_url: string | null;
  photo_path: string | null;
  pdf_url: string | null;
  pdf_path: string | null;
  pdf_filename: string | null;
  vote_count: number;
  created_at: string;
  updated_at: string;
}

export interface IpLock {
  id: string;
  election_id: string;
  ip_address: string;
  user_agent_hint: string | null;
  status: "locked" | "released";
  is_active: boolean;
  voted_at: string;
  released_at: string | null;
  released_by: string | null;
  release_note: string | null;
}

export interface VoteStatusResponse {
  hasVoted: boolean;
  ipMasked: string;
  votedAt: string | null;
  serverConfigured: boolean;
}
