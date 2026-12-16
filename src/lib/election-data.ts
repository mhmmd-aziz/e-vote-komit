import { createClient } from "@/lib/supabase/server";
import type { Candidate, Election } from "@/lib/types";

export async function getActiveElectionAndCandidates(): Promise<{
  election: Election | null;
  candidates: Candidate[];
}> {
  const supabase = await createClient();

  const { data: elections, error: electionError } = await supabase
    .from("elections")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(1);

  if (electionError || !elections || elections.length === 0) {
    return { election: null, candidates: [] };
  }

  const election = elections[0] as Election;

  const { data: candidates, error: candError } = await supabase
    .from("candidates")
    .select("*")
    .eq("election_id", election.id)
    .order("candidate_number", { ascending: true });

  if (candError || !candidates) {
    return { election, candidates: [] };
  }

  return {
    election,
    candidates: candidates as Candidate[],
  };
}
